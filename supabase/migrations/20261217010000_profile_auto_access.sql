-- Deploy together with the app. auto.profile_id remains as a compatibility field.
BEGIN;

-- Only existing owners are carried forward; reciprocal profile shares are not migrated.
DO $initial$
BEGIN
  IF pg_catalog.to_regprocedure('public.accessible_auto_ids(bigint,boolean)') IS NULL THEN
    DELETE FROM public.profile_auto WHERE access_level <> 'owner';
  END IF;
END;
$initial$;
INSERT INTO public.profile_auto (profile_id, auto_id, access_level)
SELECT profile_id, auto_id, 'owner' FROM public.auto
ON CONFLICT (profile_id, auto_id) DO UPDATE SET access_level = 'owner';
UPDATE public.profile p SET default_auto_id = NULL
WHERE p.default_auto_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM public.profile_auto pa
  WHERE pa.profile_id = p.profile_id AND pa.auto_id = p.default_auto_id
);

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profile p
    WHERE p.user_id = auth.uid() AND p.is_active AND p.admin_level > 0);
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.has_auto_access(target_auto_id bigint, target_access_levels text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profile_auto pa
    JOIN public.profile p ON p.profile_id = pa.profile_id
    WHERE pa.auto_id = target_auto_id AND pa.access_level = ANY(target_access_levels)
      AND p.user_id = auth.uid() AND p.is_active
  );
$$;

CREATE OR REPLACE FUNCTION public.accessible_auto_ids(target_profile_id bigint, owners_only boolean DEFAULT false)
RETURNS TABLE(auto_id bigint) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profile p WHERE p.profile_id = target_profile_id
                 AND p.user_id = auth.uid() AND p.is_active) THEN
    RAISE EXCEPTION 'The requested profile is not accessible' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT pa.auto_id FROM public.profile_auto pa
    WHERE pa.profile_id = target_profile_id AND (NOT owners_only OR pa.access_level = 'owner');
END;
$$;

CREATE OR REPLACE FUNCTION public.can_view_shared_auto(target_auto_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.auto a WHERE a.auto_id = target_auto_id
    AND (a."isTemplate" OR public.is_admin()
      OR public.has_auto_access(a.auto_id, ARRAY['owner','editor','viewer'])));
$$;

CREATE OR REPLACE FUNCTION public.can_edit_shared_auto(target_auto_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.auto a WHERE a.auto_id = target_auto_id
    AND (public.is_admin() OR (NOT a."isTemplate"
      AND public.has_auto_access(a.auto_id, ARRAY['owner','editor']))));
$$;

CREATE OR REPLACE FUNCTION public.can_view_auto_records(target_auto_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.is_admin() OR public.has_auto_access(target_auto_id, ARRAY['owner','editor','viewer']);
$$;

REVOKE ALL ON FUNCTION public.has_auto_access(bigint, text[]),
  public.accessible_auto_ids(bigint, boolean), public.can_view_shared_auto(bigint),
  public.can_edit_shared_auto(bigint), public.can_view_auto_records(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_auto_access(bigint, text[]),
  public.accessible_auto_ids(bigint, boolean), public.can_view_shared_auto(bigint),
  public.can_edit_shared_auto(bigint), public.can_view_auto_records(bigint) TO authenticated;

-- The compatibility owner is set only at creation or by the owner-management RPC.
DROP TRIGGER IF EXISTS auto_sync_profile_auto_owner ON public.auto;
CREATE TRIGGER auto_sync_profile_auto_owner AFTER INSERT ON public.auto
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_auto_owner();

CREATE OR REPLACE FUNCTION public.protect_auto_owner()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user = 'authenticated' AND
     (NEW.profile_id IS DISTINCT FROM OLD.profile_id OR
      (NEW."isTemplate" IS DISTINCT FROM OLD."isTemplate" AND NOT public.is_admin())) THEN
    RAISE EXCEPTION 'Cannot change auto ownership or template status';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_auto_owner ON public.auto;
CREATE TRIGGER protect_auto_owner BEFORE UPDATE ON public.auto
FOR EACH ROW EXECUTE FUNCTION public.protect_auto_owner();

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
  INSERT INTO public.auto(profile_id, "isTemplate", year, make, model, color, vin,
    purchase_date, purchase_amount, purchase_mileage)
  VALUES (owner_profile, template, (auto_data->>'year')::integer, auto_data->>'make',
    auto_data->>'model', auto_data->>'color', auto_data->>'vin',
    (auto_data->>'purchase_date')::date, (auto_data->>'purchase_amount')::integer,
    (auto_data->>'purchase_mileage')::integer)
  RETURNING * INTO created_auto;
  RETURN created_auto;
END;
$$;
REVOKE ALL ON FUNCTION public.create_owned_auto(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_owned_auto(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_auto_access(target_auto_id bigint)
RETURNS TABLE(profile_id bigint, email text, access_level text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_auto_access(target_auto_id, ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only owners can manage auto access' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT pa.profile_id, u.email::text, pa.access_level
    FROM public.profile_auto pa JOIN public.profile p ON p.profile_id = pa.profile_id
    JOIN auth.users u ON u.id = p.user_id WHERE pa.auto_id = target_auto_id
    ORDER BY u.email;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_auto_access(target_auto_id bigint, target_email text, target_level text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_profile bigint;
  old_level text;
  primary_owner bigint;
  replacement bigint;
BEGIN
  IF target_level IS NOT NULL AND target_level NOT IN ('owner', 'editor', 'viewer') THEN
    RAISE EXCEPTION 'Invalid access level';
  END IF;
  SELECT a.profile_id INTO primary_owner FROM public.auto a
    WHERE a.auto_id = target_auto_id FOR UPDATE;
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
  IF old_level = 'owner' AND target_level IS DISTINCT FROM 'owner' THEN
    SELECT pa.profile_id INTO replacement FROM public.profile_auto pa
      WHERE pa.auto_id = target_auto_id AND pa.profile_id <> target_profile
        AND pa.access_level = 'owner' ORDER BY pa.profile_id LIMIT 1;
    IF replacement IS NULL THEN RAISE EXCEPTION 'An auto must have at least one owner'; END IF;
    IF primary_owner = target_profile THEN
      UPDATE public.auto SET profile_id = replacement WHERE auto_id = target_auto_id;
    END IF;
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
REVOKE ALL ON FUNCTION public.list_auto_access(bigint), public.set_auto_access(bigint, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_auto_access(bigint), public.set_auto_access(bigint, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_owned_autos_on_profile_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.profile SET default_auto_id = NULL WHERE default_auto_id IN
    (SELECT auto_id FROM public.profile_auto WHERE profile_id = OLD.profile_id AND access_level = 'owner');
  DELETE FROM public.auto WHERE auto_id IN
    (SELECT auto_id FROM public.profile_auto WHERE profile_id = OLD.profile_id AND access_level = 'owner');
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS delete_owned_autos_on_profile_delete ON public.profile;
CREATE TRIGGER delete_owned_autos_on_profile_delete BEFORE DELETE ON public.profile
FOR EACH ROW EXECUTE FUNCTION public.delete_owned_autos_on_profile_delete();
REVOKE ALL ON FUNCTION public.delete_owned_autos_on_profile_delete() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.protect_profile_privileges()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() = 'authenticated' AND NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.user_id IS DISTINCT FROM auth.uid() OR NEW.admin_level <> 0 OR NOT NEW.is_active THEN
        RAISE EXCEPTION 'Cannot create a privileged profile';
      END IF;
    ELSIF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.admin_level IS DISTINCT FROM OLD.admin_level
       OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Cannot change profile privileges';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_profile_privileges ON public.profile;
CREATE TRIGGER protect_profile_privileges BEFORE INSERT OR UPDATE ON public.profile
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileges();
REVOKE ALL ON FUNCTION public.protect_profile_privileges() FROM PUBLIC, anon, authenticated;

-- Replace all policies on these vehicle tables: permissive policies combine with OR.
DO $policies$
DECLARE p record;
BEGIN
  FOR p IN SELECT schemaname, tablename, policyname FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename IN ('profile', 'auto', 'profile_auto', 'mileage',
      'fuel_log', 'schedule', 'service', 'service_order', 'service_log')
  LOOP
    EXECUTE pg_catalog.format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
  END LOOP;
END;
$policies$;

ALTER TABLE public.profile_auto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mileage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_log ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.profile_auto FROM PUBLIC, anon, authenticated;

CREATE POLICY profile_select ON public.profile FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY profile_insert ON public.profile FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() OR public.is_admin());
CREATE POLICY profile_update ON public.profile FOR UPDATE TO authenticated
USING (user_id = auth.uid() OR public.is_admin())
WITH CHECK (user_id = auth.uid() OR public.is_admin());
CREATE POLICY profile_delete ON public.profile FOR DELETE TO authenticated USING (public.is_admin());
CREATE POLICY association_select ON public.profile_auto FOR SELECT TO authenticated
USING (public.is_admin() OR public.has_auto_access(auto_id, ARRAY['owner','editor','viewer']));
CREATE POLICY auto_select ON public.auto FOR SELECT TO authenticated
USING (public.can_view_shared_auto(auto_id));
CREATE POLICY auto_insert ON public.auto FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.profile p WHERE p.profile_id = auto.profile_id
  AND p.user_id = auth.uid() AND p.is_active) AND (NOT "isTemplate" OR public.is_admin()));
CREATE POLICY auto_update ON public.auto FOR UPDATE TO authenticated
USING (public.can_edit_shared_auto(auto_id)) WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY auto_delete ON public.auto FOR DELETE TO authenticated
USING (public.is_admin());

CREATE POLICY mileage_select ON public.mileage FOR SELECT TO authenticated USING (public.can_view_auto_records(auto_id));
CREATE POLICY mileage_insert ON public.mileage FOR INSERT TO authenticated WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY mileage_update ON public.mileage FOR UPDATE TO authenticated USING (public.can_edit_shared_auto(auto_id)) WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY mileage_delete ON public.mileage FOR DELETE TO authenticated USING (public.can_edit_shared_auto(auto_id));
CREATE POLICY fuel_select ON public.fuel_log FOR SELECT TO authenticated USING (public.can_view_auto_records(auto_id));
CREATE POLICY fuel_insert ON public.fuel_log FOR INSERT TO authenticated WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY fuel_update ON public.fuel_log FOR UPDATE TO authenticated USING (public.can_edit_shared_auto(auto_id)) WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY fuel_delete ON public.fuel_log FOR DELETE TO authenticated USING (public.can_edit_shared_auto(auto_id));
CREATE POLICY schedule_select ON public.schedule FOR SELECT TO authenticated USING (public.can_view_shared_auto(auto_id));
CREATE POLICY schedule_insert ON public.schedule FOR INSERT TO authenticated WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY schedule_update ON public.schedule FOR UPDATE TO authenticated USING (public.can_edit_shared_auto(auto_id)) WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY schedule_delete ON public.schedule FOR DELETE TO authenticated USING (public.can_edit_shared_auto(auto_id));
CREATE POLICY service_select ON public.service FOR SELECT TO authenticated USING (EXISTS
  (SELECT 1 FROM public.schedule s WHERE s.schedule_id = service.schedule_id AND public.can_view_shared_auto(s.auto_id)));
CREATE POLICY service_insert ON public.service FOR INSERT TO authenticated WITH CHECK (EXISTS
  (SELECT 1 FROM public.schedule s WHERE s.schedule_id = service.schedule_id AND public.can_edit_shared_auto(s.auto_id)));
CREATE POLICY service_update ON public.service FOR UPDATE TO authenticated USING (EXISTS
  (SELECT 1 FROM public.schedule s WHERE s.schedule_id = service.schedule_id AND public.can_edit_shared_auto(s.auto_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.schedule s WHERE s.schedule_id = service.schedule_id AND public.can_edit_shared_auto(s.auto_id)));
CREATE POLICY service_delete ON public.service FOR DELETE TO authenticated USING (EXISTS
  (SELECT 1 FROM public.schedule s WHERE s.schedule_id = service.schedule_id AND public.can_edit_shared_auto(s.auto_id)));
CREATE POLICY service_order_select ON public.service_order FOR SELECT TO authenticated USING (public.can_view_auto_records(auto_id));
CREATE POLICY service_order_insert ON public.service_order FOR INSERT TO authenticated WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY service_order_update ON public.service_order FOR UPDATE TO authenticated USING (public.can_edit_shared_auto(auto_id)) WITH CHECK (public.can_edit_shared_auto(auto_id));
CREATE POLICY service_order_delete ON public.service_order FOR DELETE TO authenticated USING (public.can_edit_shared_auto(auto_id));
CREATE POLICY service_log_select ON public.service_log FOR SELECT TO authenticated USING (EXISTS
  (SELECT 1 FROM public.service_order so WHERE so.service_order_id = service_log.service_order_id AND public.can_view_auto_records(so.auto_id)));
CREATE POLICY service_log_insert ON public.service_log FOR INSERT TO authenticated WITH CHECK (EXISTS
  (SELECT 1 FROM public.service_order so WHERE so.service_order_id = service_log.service_order_id AND public.can_edit_shared_auto(so.auto_id)));
CREATE POLICY service_log_update ON public.service_log FOR UPDATE TO authenticated USING (EXISTS
  (SELECT 1 FROM public.service_order so WHERE so.service_order_id = service_log.service_order_id AND public.can_edit_shared_auto(so.auto_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.service_order so WHERE so.service_order_id = service_log.service_order_id AND public.can_edit_shared_auto(so.auto_id)));
CREATE POLICY service_log_delete ON public.service_log FOR DELETE TO authenticated USING (EXISTS
  (SELECT 1 FROM public.service_order so WHERE so.service_order_id = service_log.service_order_id AND public.can_edit_shared_auto(so.auto_id)));

DROP POLICY IF EXISTS "Users can view their own auto photos" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload photos for their own autos" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete photos for their own autos" ON storage.objects;
DROP POLICY IF EXISTS "Users can view invoices for their own autos" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload invoices for their own autos" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete invoices for their own autos" ON storage.objects;
DROP POLICY IF EXISTS shared_auto_files ON storage.objects;
DROP POLICY IF EXISTS vehicle_files_select ON storage.objects;
DROP POLICY IF EXISTS vehicle_files_insert ON storage.objects;
DROP POLICY IF EXISTS vehicle_files_update ON storage.objects;
DROP POLICY IF EXISTS vehicle_files_delete ON storage.objects;
CREATE POLICY vehicle_files_select ON storage.objects FOR SELECT TO authenticated USING
  (bucket_id IN ('auto-photos','service-invoices') AND EXISTS
    (SELECT 1 FROM public.auto a WHERE a.auto_id::text = (storage.foldername(name))[2]
      AND (public.can_view_auto_records(a.auto_id)
        OR (bucket_id = 'auto-photos' AND a."isTemplate"))));
CREATE POLICY vehicle_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK
  (bucket_id IN ('auto-photos','service-invoices') AND EXISTS
    (SELECT 1 FROM public.auto a WHERE a.auto_id::text = (storage.foldername(name))[2]
      AND public.can_edit_shared_auto(a.auto_id)));
CREATE POLICY vehicle_files_update ON storage.objects FOR UPDATE TO authenticated USING
  (bucket_id IN ('auto-photos','service-invoices') AND EXISTS
    (SELECT 1 FROM public.auto a WHERE a.auto_id::text = (storage.foldername(name))[2]
      AND public.can_edit_shared_auto(a.auto_id)))
  WITH CHECK (bucket_id IN ('auto-photos','service-invoices') AND EXISTS
    (SELECT 1 FROM public.auto a WHERE a.auto_id::text = (storage.foldername(name))[2]
      AND public.can_edit_shared_auto(a.auto_id)));
CREATE POLICY vehicle_files_delete ON storage.objects FOR DELETE TO authenticated USING
  (bucket_id IN ('auto-photos','service-invoices') AND EXISTS
    (SELECT 1 FROM public.auto a WHERE a.auto_id::text = (storage.foldername(name))[2]
      AND public.can_edit_shared_auto(a.auto_id)));

NOTIFY pgrst, 'reload schema';
COMMIT;
