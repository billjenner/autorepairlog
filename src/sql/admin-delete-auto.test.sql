-- Run against a test database after the sharing, cascade, and admin-delete-auto migrations.
BEGIN;

DO $test$
DECLARE
  admin_id uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  admin_profile bigint;
  owner_profile bigint;
  auto_key bigint;
  other_auto bigint;
  schedule_key bigint;
  service_key bigint;
BEGIN
  INSERT INTO auth.users(id, email)
  VALUES (admin_id, admin_id::text || '@example.invalid'),
         (owner_id, owner_id::text || '@example.invalid');
  INSERT INTO public.profile(user_id, admin_level)
  VALUES (admin_id, 1) RETURNING profile_id INTO admin_profile;
  INSERT INTO public.profile(user_id)
  VALUES (owner_id) RETURNING profile_id INTO owner_profile;
  INSERT INTO public.auto(profile_id) VALUES (owner_profile) RETURNING auto_id INTO auto_key;
  INSERT INTO public.auto(profile_id) VALUES (owner_profile) RETURNING auto_id INTO other_auto;
  INSERT INTO public.schedule(auto_id) VALUES (auto_key) RETURNING schedule_id INTO schedule_key;
  INSERT INTO public.service(schedule_id) VALUES (schedule_key) RETURNING service_id INTO service_key;
  INSERT INTO public.mileage(auto_id, miles) VALUES (auto_key, 10);
  UPDATE public.profile SET default_auto_id = auto_key
  WHERE profile_id IN (admin_profile, owner_profile);

  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    PERFORM public.admin_delete_auto(auto_key);
    RAISE EXCEPTION 'Non-admin was allowed to permanently delete an auto';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM public.auto WHERE auto_id = auto_key) THEN
    RAISE EXCEPTION 'Denied deletion changed the auto';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', admin_id::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.admin_delete_auto(auto_key) THEN
    RAISE EXCEPTION 'Admin deletion did not report success';
  END IF;
  IF public.admin_delete_auto(auto_key) THEN
    RAISE EXCEPTION 'Deleting a missing auto reported success';
  END IF;
  EXECUTE 'RESET ROLE';
  IF EXISTS (SELECT 1 FROM public.auto WHERE auto_id = auto_key)
    OR EXISTS (SELECT 1 FROM public.schedule WHERE schedule_id = schedule_key)
    OR EXISTS (SELECT 1 FROM public.service WHERE service_id = service_key)
    OR EXISTS (SELECT 1 FROM public.mileage WHERE auto_id = auto_key)
    OR EXISTS (SELECT 1 FROM public.profile WHERE default_auto_id = auto_key)
    OR NOT EXISTS (SELECT 1 FROM public.auto WHERE auto_id = other_auto)
  THEN
    RAISE EXCEPTION 'Admin deletion did not clear references or preserve unrelated records';
  END IF;
END
$test$;

ROLLBACK;
