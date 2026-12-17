-- Run against a test database after 20261217050000_revoke_shared_auto_access_on_deactivate.sql.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  owner_user uuid := gen_random_uuid();
  editor_user uuid := gen_random_uuid();
  viewer_user uuid := gen_random_uuid();
  owner_profile bigint;
  editor_profile bigint;
  viewer_profile bigint;
  vehicle bigint;
BEGIN
  INSERT INTO auth.users(id, email, email_confirmed_at)
  VALUES (owner_user, owner_user::text || '@example.invalid', now()),
         (editor_user, editor_user::text || '@example.invalid', now()),
         (viewer_user, viewer_user::text || '@example.invalid', now());
  INSERT INTO public.profile(user_id) VALUES (owner_user) RETURNING profile_id INTO owner_profile;
  INSERT INTO public.profile(user_id) VALUES (editor_user) RETURNING profile_id INTO editor_profile;
  INSERT INTO public.profile(user_id) VALUES (viewer_user) RETURNING profile_id INTO viewer_profile;
  INSERT INTO public.auto("isTemplate", make) VALUES (false, 'Shared')
    RETURNING auto_id INTO vehicle;
  INSERT INTO public.profile_auto(profile_id, auto_id, access_level)
  VALUES (owner_profile, vehicle, 'owner'),
         (editor_profile, vehicle, 'editor'),
         (viewer_profile, vehicle, 'viewer');
  INSERT INTO public.profile_auto(auto_id, pending_email, access_level)
  VALUES (vehicle, 'pending@example.invalid', 'viewer');
  UPDATE public.profile SET default_auto_id = vehicle
    WHERE profile_id IN (owner_profile, editor_profile, viewer_profile);

  PERFORM set_config('request.jwt.claim.sub', viewer_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    PERFORM public.deactivate_auto(vehicle);
    RAISE EXCEPTION 'Viewer could delete the auto';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claim.sub', editor_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.deactivate_auto(vehicle) THEN
    RAISE EXCEPTION 'Editor could not delete the auto';
  END IF;
  EXECUTE 'RESET ROLE';

  IF (SELECT is_active FROM public.auto WHERE auto_id = vehicle)
     OR EXISTS (SELECT 1 FROM public.profile_auto WHERE auto_id = vehicle)
     OR EXISTS (SELECT 1 FROM public.profile
                WHERE profile_id IN (owner_profile, editor_profile, viewer_profile)
                  AND default_auto_id = vehicle) THEN
    RAISE EXCEPTION 'Deleting the auto did not revoke shared access and clear defaults';
  END IF;
END
$test$;
ROLLBACK;
