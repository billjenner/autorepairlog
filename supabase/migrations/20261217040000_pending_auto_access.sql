-- Deploy with the matching app. Pending access is claimed only by a verified email.
BEGIN;

ALTER TABLE public.profile_auto
  ALTER COLUMN profile_id DROP NOT NULL,
  ADD COLUMN pending_email text,
  ADD CONSTRAINT profile_auto_identity_check CHECK (
    (profile_id IS NOT NULL AND pending_email IS NULL)
    OR (profile_id IS NULL AND pending_email IS NOT NULL
        AND pending_email = pg_catalog.lower(pg_catalog.btrim(pending_email))
        AND pending_email ~ '^[^[:space:]@]+@[^[:space:]@]+$')
  );
CREATE UNIQUE INDEX profile_auto_pending_email_unique
  ON public.profile_auto(auto_id, pending_email) WHERE pending_email IS NOT NULL;

-- Only owners can see pending email addresses through list_auto_access.
REVOKE SELECT ON public.profile_auto FROM PUBLIC, anon, authenticated;
GRANT SELECT (profile_auto_id, profile_id, auto_id, access_level, created_at)
  ON public.profile_auto TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_pending_auto_access(target_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_profile bigint;
  verified_email text;
  pending record;
BEGIN
  SELECT p.profile_id, pg_catalog.lower(pg_catalog.btrim(u.email))
    INTO target_profile, verified_email
    FROM public.profile p JOIN auth.users u ON u.id = p.user_id
    WHERE p.user_id = target_user_id AND p.is_active AND u.email_confirmed_at IS NOT NULL;
  IF NOT FOUND THEN RETURN; END IF;

  IF EXISTS (SELECT 1 FROM public.profile_auto WHERE pending_email = verified_email)
     AND (SELECT count(*) FROM public.profile p JOIN auth.users u ON u.id = p.user_id
          WHERE p.is_active AND u.email_confirmed_at IS NOT NULL
            AND pg_catalog.lower(pg_catalog.btrim(u.email)) = verified_email) <> 1 THEN
    RAISE EXCEPTION 'Email does not identify a unique profile';
  END IF;

  FOR pending IN SELECT pa.auto_id FROM public.profile_auto pa
    WHERE pa.pending_email = verified_email ORDER BY pa.auto_id
  LOOP
    PERFORM 1 FROM public.auto WHERE auto_id = pending.auto_id FOR UPDATE;
    -- Preserve existing access if an already-associated profile claims another grant.
    UPDATE public.profile_auto existing
      SET access_level = CASE
        WHEN existing.access_level = 'owner' OR invitation.access_level = 'owner' THEN 'owner'
        WHEN existing.access_level = 'editor' OR invitation.access_level = 'editor' THEN 'editor'
        ELSE 'viewer'
      END
      FROM public.profile_auto invitation
      WHERE existing.auto_id = pending.auto_id AND existing.profile_id = target_profile
        AND invitation.auto_id = existing.auto_id AND invitation.pending_email = verified_email;
    IF FOUND THEN
      DELETE FROM public.profile_auto
        WHERE auto_id = pending.auto_id AND pending_email = verified_email;
    ELSE
      UPDATE public.profile_auto SET profile_id = target_profile, pending_email = NULL
        WHERE auto_id = pending.auto_id AND pending_email = verified_email;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_pending_auto_access(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_pending_auto_access_for_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.claim_pending_auto_access(NEW.user_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER claim_pending_auto_access_for_profile
  AFTER INSERT OR UPDATE OF user_id, is_active ON public.profile
  FOR EACH ROW EXECUTE FUNCTION public.claim_pending_auto_access_for_profile();
REVOKE ALL ON FUNCTION public.claim_pending_auto_access_for_profile() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_pending_auto_access_for_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.claim_pending_auto_access(NEW.id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER claim_pending_auto_access_for_user
  AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.claim_pending_auto_access_for_user();
REVOKE ALL ON FUNCTION public.claim_pending_auto_access_for_user() FROM PUBLIC, anon, authenticated;

-- Reconcile a grant created concurrently with profile creation or email verification.
CREATE OR REPLACE FUNCTION public.accessible_auto_ids(target_profile_id bigint, owners_only boolean DEFAULT false)
RETURNS TABLE(auto_id bigint) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profile p WHERE p.profile_id = target_profile_id
                 AND p.user_id = auth.uid() AND p.is_active) THEN
    RAISE EXCEPTION 'The requested profile is not accessible' USING ERRCODE = '42501';
  END IF;
  PERFORM public.claim_pending_auto_access(auth.uid());
  RETURN QUERY SELECT pa.auto_id FROM public.profile_auto pa
    WHERE pa.profile_id = target_profile_id AND (NOT owners_only OR pa.access_level = 'owner');
END;
$$;

CREATE OR REPLACE FUNCTION public.list_auto_access(target_auto_id bigint)
RETURNS TABLE(profile_id bigint, email text, access_level text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_auto_access(target_auto_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only owners can manage auto access' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT pa.profile_id, COALESCE(pa.pending_email, u.email::text), pa.access_level
    FROM public.profile_auto pa LEFT JOIN public.profile p ON p.profile_id = pa.profile_id
    LEFT JOIN auth.users u ON u.id = p.user_id WHERE pa.auto_id = target_auto_id
    ORDER BY COALESCE(pa.pending_email, u.email::text);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_auto_access(target_auto_id bigint, target_email text, target_level text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  normalized_email text := pg_catalog.lower(pg_catalog.btrim(target_email));
  target_profile bigint;
  profile_count bigint;
  old_level text;
BEGIN
  IF normalized_email IS NULL OR normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address';
  END IF;
  IF target_level IS NOT NULL AND target_level NOT IN ('owner', 'editor', 'viewer') THEN
    RAISE EXCEPTION 'Invalid access level';
  END IF;
  PERFORM 1 FROM public.auto a WHERE a.auto_id = target_auto_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_auto_access(target_auto_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only owners can manage auto access' USING ERRCODE = '42501';
  END IF;
  SELECT count(*), min(p.profile_id) INTO profile_count, target_profile
    FROM public.profile p JOIN auth.users u ON u.id = p.user_id
    WHERE p.is_active AND u.email_confirmed_at IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(u.email)) = normalized_email;
  IF profile_count > 1 THEN RAISE EXCEPTION 'Email does not identify a unique profile'; END IF;

  IF target_profile IS NULL THEN
    IF target_level IS NULL THEN
      DELETE FROM public.profile_auto
        WHERE auto_id = target_auto_id AND pending_email = normalized_email;
      IF NOT FOUND THEN RAISE EXCEPTION 'The email does not have access to this auto'; END IF;
    ELSE
      INSERT INTO public.profile_auto(auto_id, pending_email, access_level)
        VALUES (target_auto_id, normalized_email, target_level)
        ON CONFLICT (auto_id, pending_email) WHERE pending_email IS NOT NULL
        DO UPDATE SET access_level = EXCLUDED.access_level;
    END IF;
    RETURN;
  END IF;

  -- A profile may have appeared after the pending grant was created.
  IF EXISTS (SELECT 1 FROM public.profile_auto
             WHERE auto_id = target_auto_id AND pending_email = normalized_email) THEN
    IF EXISTS (SELECT 1 FROM public.profile_auto
               WHERE auto_id = target_auto_id AND profile_id = target_profile) THEN
      DELETE FROM public.profile_auto
        WHERE auto_id = target_auto_id AND pending_email = normalized_email;
    ELSE
      UPDATE public.profile_auto SET profile_id = target_profile, pending_email = NULL
        WHERE auto_id = target_auto_id AND pending_email = normalized_email;
    END IF;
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

NOTIFY pgrst, 'reload schema';
COMMIT;
