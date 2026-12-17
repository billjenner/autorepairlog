-- Run against a test database after 20261217030000_drop_auto_profile_id.sql.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  user_a uuid := gen_random_uuid();
  user_b uuid := gen_random_uuid();
  user_c uuid := gen_random_uuid();
  user_d uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  profile_a bigint;
  profile_b bigint;
  profile_c bigint;
  profile_d bigint;
  vehicle bigint;
  n integer;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_attribute
             WHERE attrelid = 'public.auto'::regclass
               AND attname = 'profile_id' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'The legacy auto profile column still exists';
  END IF;
  INSERT INTO auth.users(id, email, email_confirmed_at)
  VALUES (user_a, user_a::text || '@example.invalid', now()),
         (user_b, user_b::text || '@example.invalid', now()),
         (user_c, user_c::text || '@example.invalid', now()),
         (user_d, user_d::text || '@example.invalid', now()),
         (stranger, stranger::text || '@example.invalid', now());
  INSERT INTO public.profile(user_id) VALUES (user_a) RETURNING profile_id INTO profile_a;
  INSERT INTO public.profile(user_id) VALUES (user_b) RETURNING profile_id INTO profile_b;
  INSERT INTO public.profile(user_id) VALUES (user_c) RETURNING profile_id INTO profile_c;
  INSERT INTO public.profile(user_id) VALUES (user_d) RETURNING profile_id INTO profile_d;
  INSERT INTO public.profile(user_id, admin_level, is_active) VALUES (stranger, 1, false);
  PERFORM set_config('request.jwt.claim.sub', user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT auto_id INTO vehicle FROM public.create_owned_auto(
    jsonb_build_object('profile_id', profile_a, 'isTemplate', false, 'make', 'Test'));
  PERFORM public.set_auto_access(vehicle, user_b::text || '@example.invalid', 'editor');
  PERFORM public.set_auto_access(vehicle, user_c::text || '@example.invalid', 'viewer');
  PERFORM public.set_auto_access(vehicle, user_d::text || '@example.invalid', 'owner');
  INSERT INTO public.mileage(auto_id, miles) VALUES (vehicle, 100);
  INSERT INTO storage.objects(bucket_id, name)
  VALUES ('service-invoices', profile_a::text || '/' || vehicle::text || '/test.pdf');
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub', user_b::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE public.auto SET make = 'Editor changed' WHERE auto_id = vehicle;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Editor could not update auto'; END IF;
  INSERT INTO public.mileage(auto_id, miles) VALUES (vehicle, 200);
  BEGIN
    PERFORM public.set_auto_access(vehicle, user_c::text || '@example.invalid', 'owner');
    RAISE EXCEPTION 'Editor could change access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub', user_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT EXISTS (SELECT 1 FROM public.auto WHERE auto_id = vehicle)
     OR NOT EXISTS (SELECT 1 FROM public.accessible_auto_ids(profile_c, false) WHERE auto_id = vehicle)
     OR EXISTS (SELECT 1 FROM public.accessible_auto_ids(profile_c, true) WHERE auto_id = vehicle)
  THEN RAISE EXCEPTION 'Viewer access is incorrect'; END IF;
  UPDATE public.auto SET make = 'Viewer changed' WHERE auto_id = vehicle;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'Viewer could update auto'; END IF;
  IF (SELECT count(*) FROM public.mileage WHERE auto_id = vehicle) <> 2 THEN
    RAISE EXCEPTION 'Viewer cannot see mileage';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects
                 WHERE bucket_id = 'service-invoices' AND name LIKE '%/test.pdf') THEN
    RAISE EXCEPTION 'Viewer cannot see the invoice';
  END IF;
  BEGIN
    INSERT INTO public.mileage(auto_id, miles) VALUES (vehicle, 300);
    RAISE EXCEPTION 'Viewer could insert mileage';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO storage.objects(bucket_id, name)
    VALUES ('service-invoices', profile_c::text || '/' || vehicle::text || '/denied.pdf');
    RAISE EXCEPTION 'Viewer could upload an invoice';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.profile SET admin_level = 1 WHERE profile_id = profile_c;
    RAISE EXCEPTION 'Viewer could grant themselves admin access';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Viewer could grant themselves admin access' THEN RAISE; END IF;
  END;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.role', '', true);
  PERFORM set_config('request.jwt.claim.sub', stranger::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF EXISTS (SELECT 1 FROM public.auto WHERE auto_id = vehicle)
     OR EXISTS (SELECT 1 FROM public.mileage WHERE auto_id = vehicle)
     OR EXISTS (SELECT 1 FROM storage.objects WHERE name LIKE '%/test.pdf')
  THEN RAISE EXCEPTION 'Unassociated user can see vehicle records'; END IF;
  EXECUTE 'RESET ROLE';

  UPDATE public.profile SET default_auto_id = vehicle WHERE profile_id = profile_c;
  PERFORM set_config('request.jwt.claim.sub', user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.set_auto_access(vehicle, user_c::text || '@example.invalid', NULL);
  EXECUTE 'RESET ROLE';
  IF (SELECT default_auto_id FROM public.profile WHERE profile_id = profile_c) IS NOT NULL THEN
    RAISE EXCEPTION 'Revoking access did not clear the default auto';
  END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.set_auto_access(vehicle, user_c::text || '@example.invalid', 'viewer');
  PERFORM public.set_auto_access(vehicle, user_a::text || '@example.invalid', NULL);
  EXECUTE 'RESET ROLE';
  IF EXISTS (SELECT 1 FROM public.profile_auto WHERE auto_id = vehicle AND profile_id = profile_a)
     OR NOT EXISTS (SELECT 1 FROM public.profile_auto
                    WHERE auto_id = vehicle AND profile_id = profile_d AND access_level = 'owner') THEN
    RAISE EXCEPTION 'Owner associations were not updated';
  END IF;
  DELETE FROM public.profile WHERE profile_id = profile_a;
  IF NOT EXISTS (SELECT 1 FROM public.auto WHERE auto_id = vehicle) THEN
    RAISE EXCEPTION 'Removing a former owner deleted the auto';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', user_d::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    PERFORM public.set_auto_access(vehicle, user_d::text || '@example.invalid', NULL);
    RAISE EXCEPTION 'Last owner could be removed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Last owner could be removed' THEN RAISE; END IF;
  END;
  EXECUTE 'RESET ROLE';
  UPDATE public.profile SET default_auto_id = vehicle WHERE profile_id = profile_c;
  DELETE FROM public.profile WHERE profile_id = profile_d;
  IF EXISTS (SELECT 1 FROM public.auto WHERE auto_id = vehicle)
     OR (SELECT default_auto_id FROM public.profile WHERE profile_id = profile_c) IS NOT NULL
  THEN RAISE EXCEPTION 'Owner deletion did not remove the auto and clear defaults'; END IF;
END
$test$;
ROLLBACK;
