-- Deploy with the matching app. The unused column is retained for a later removal.
BEGIN;

DROP TRIGGER IF EXISTS auto_sync_profile_auto_owner ON public.auto;
DROP FUNCTION IF EXISTS public.sync_profile_auto_owner();

-- A former owner's profile must not delete an auto after ownership is revoked.
ALTER TABLE public.auto
  ALTER COLUMN profile_id DROP NOT NULL,
  DROP CONSTRAINT auto_profile_id_fkey,
  ADD CONSTRAINT auto_profile_id_fkey FOREIGN KEY (profile_id)
    REFERENCES public.profile(profile_id) ON DELETE SET NULL;

DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_attribute a ON a.attrelid = c.conrelid
      AND a.attname = 'profile_id' AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.auto'::regclass
      AND c.confrelid = 'public.profile'::regclass
      AND c.contype = 'f' AND c.confdeltype <> 'n'
  ) THEN
    RAISE EXCEPTION 'Unexpected auto profile foreign key; review it before deployment';
  END IF;
END;
$check$;

CREATE OR REPLACE FUNCTION public.protect_auto_owner()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user = 'authenticated'
     AND NEW."isTemplate" IS DISTINCT FROM OLD."isTemplate"
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Cannot change auto template status';
  END IF;
  RETURN NEW;
END;
$$;

-- New autos and their owner associations are created atomically.
CREATE OR REPLACE FUNCTION public.create_owned_auto(auto_data jsonb)
RETURNS public.auto LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  owner_profile bigint;
  created_auto public.auto;
  template boolean := COALESCE((auto_data->>'isTemplate')::boolean, false);
BEGIN
  SELECT p.profile_id INTO owner_profile FROM public.profile p
    WHERE p.user_id = auth.uid() AND p.is_active;
  IF owner_profile IS NULL OR owner_profile IS DISTINCT FROM (auto_data->>'profile_id')::bigint
     OR (template AND NOT public.is_admin()) THEN
    RAISE EXCEPTION 'Cannot create an auto for this profile' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.auto("isTemplate", year, make, model, color, vin,
    purchase_date, purchase_amount, purchase_mileage)
  VALUES (template, (auto_data->>'year')::integer, auto_data->>'make',
    auto_data->>'model', auto_data->>'color', auto_data->>'vin',
    (auto_data->>'purchase_date')::date, (auto_data->>'purchase_amount')::integer,
    (auto_data->>'purchase_mileage')::integer)
  RETURNING * INTO created_auto;
  INSERT INTO public.profile_auto(profile_id, auto_id, access_level)
  VALUES (owner_profile, created_auto.auto_id, 'owner');
  RETURN created_auto;
END;
$$;
REVOKE ALL ON FUNCTION public.create_owned_auto(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_owned_auto(jsonb) TO authenticated;

-- Only the RPC may create autos, so a row cannot be left without an owner.
DROP POLICY IF EXISTS auto_insert ON public.auto;
DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename = 'auto'
      AND cmd IN ('INSERT', 'ALL') AND permissive = 'PERMISSIVE'
      AND roles && ARRAY['public', 'authenticated']::name[]
  ) THEN
    RAISE EXCEPTION 'Unexpected auto insert policy; review it before deployment';
  END IF;
END;
$check$;

CREATE OR REPLACE FUNCTION public.set_auto_access(target_auto_id bigint, target_email text, target_level text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_profile bigint;
  old_level text;
BEGIN
  IF target_level IS NOT NULL AND target_level NOT IN ('owner', 'editor', 'viewer') THEN
    RAISE EXCEPTION 'Invalid access level';
  END IF;
  PERFORM 1 FROM public.auto a WHERE a.auto_id = target_auto_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_auto_access(target_auto_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only owners can manage auto access' USING ERRCODE = '42501';
  END IF;
  SELECT p.profile_id INTO target_profile FROM public.profile p
    JOIN auth.users u ON u.id = p.user_id
    WHERE p.is_active AND u.email_confirmed_at IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(u.email)) = pg_catalog.lower(pg_catalog.btrim(target_email));
  IF NOT FOUND THEN RAISE EXCEPTION 'No active profile with that verified email'; END IF;
  IF (SELECT count(*) FROM public.profile p JOIN auth.users u ON u.id = p.user_id
      WHERE p.is_active AND u.email_confirmed_at IS NOT NULL
        AND pg_catalog.lower(pg_catalog.btrim(u.email)) = pg_catalog.lower(pg_catalog.btrim(target_email))) <> 1 THEN
    RAISE EXCEPTION 'Email does not identify a unique profile';
  END IF;
  SELECT pa.access_level INTO old_level FROM public.profile_auto pa
    WHERE pa.auto_id = target_auto_id AND pa.profile_id = target_profile;
  IF target_level IS NULL AND old_level IS NULL THEN
    RAISE EXCEPTION 'The profile does not have access to this auto';
  END IF;
  IF old_level = 'owner' AND target_level IS DISTINCT FROM 'owner'
     AND NOT EXISTS (SELECT 1 FROM public.profile_auto pa
       WHERE pa.auto_id = target_auto_id AND pa.profile_id <> target_profile
         AND pa.access_level = 'owner') THEN
    RAISE EXCEPTION 'An auto must have at least one owner';
  END IF;
  IF target_level IS NULL THEN
    UPDATE public.profile SET default_auto_id = NULL
      WHERE profile_id = target_profile AND default_auto_id = target_auto_id;
    DELETE FROM public.profile_auto WHERE auto_id = target_auto_id AND profile_id = target_profile;
  ELSE
    INSERT INTO public.profile_auto(profile_id, auto_id, access_level)
    VALUES (target_profile, target_auto_id, target_level)
    ON CONFLICT (profile_id, auto_id) DO UPDATE SET access_level = EXCLUDED.access_level;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_auto_access(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_auto_access(bigint, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
