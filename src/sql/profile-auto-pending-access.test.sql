-- Run against a disposable test database after 20261217040000_pending_auto_access.sql.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  owner_user uuid := gen_random_uuid();
  invited_user uuid := gen_random_uuid();
  later_user uuid := gen_random_uuid();
  removed_user uuid := gen_random_uuid();
  existing_user uuid := gen_random_uuid();
  inactive_user uuid := gen_random_uuid();
  owner_profile bigint;
  invited_profile bigint;
  later_profile bigint;
  existing_profile bigint;
  inactive_profile bigint;
  vehicle bigint;
  invited_email text := invited_user::text || '@example.invalid';
  later_email text := later_user::text || '@example.invalid';
  removed_email text := removed_user::text || '@example.invalid';
  existing_email text := existing_user::text || '@example.invalid';
  inactive_email text := inactive_user::text || '@example.invalid';
BEGIN
  INSERT INTO auth.users(id, email, email_confirmed_at)
    VALUES (owner_user, owner_user::text || '@example.invalid', now());
  INSERT INTO public.profile(user_id) VALUES (owner_user) RETURNING profile_id INTO owner_profile;
  PERFORM set_config('request.jwt.claim.sub', owner_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT auto_id INTO vehicle FROM public.create_owned_auto(
    jsonb_build_object('profile_id', owner_profile, 'isTemplate', false, 'make', 'Pending'));

  PERFORM public.set_auto_access(vehicle, '  ' || upper(invited_email) || '  ', 'owner');
  IF NOT EXISTS (SELECT 1 FROM public.list_auto_access(vehicle)
                 WHERE profile_id IS NULL AND email = invited_email AND access_level = 'owner') THEN
    RAISE EXCEPTION 'Pending owner was not listed';
  END IF;
  BEGIN
    PERFORM public.set_auto_access(vehicle, owner_user::text || '@example.invalid', NULL);
    RAISE EXCEPTION 'Pending owner allowed removal of the last linked owner';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Pending owner allowed removal of the last linked owner' THEN RAISE; END IF;
  END;
  PERFORM public.set_auto_access(vehicle, invited_email, 'editor');
  PERFORM public.set_auto_access(vehicle, later_email, 'viewer');
  PERFORM public.set_auto_access(vehicle, removed_email, 'viewer');
  PERFORM public.set_auto_access(vehicle, removed_email, NULL);
  BEGIN
    PERFORM public.set_auto_access(vehicle, 'not-an-email', 'viewer');
    RAISE EXCEPTION 'Invalid email was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Invalid email was accepted' THEN RAISE; END IF;
  END;
  EXECUTE 'RESET ROLE';

  IF has_column_privilege('authenticated', 'public.profile_auto', 'pending_email', 'SELECT') THEN
    RAISE EXCEPTION 'Pending emails are directly readable by authenticated users';
  END IF;
  INSERT INTO auth.users(id, email) VALUES (invited_user, invited_email);
  INSERT INTO public.profile(user_id) VALUES (invited_user) RETURNING profile_id INTO invited_profile;
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE auto_id = vehicle AND pending_email = invited_email AND profile_id IS NULL) THEN
    RAISE EXCEPTION 'Unverified email claimed access';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', invited_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF public.has_auto_access(vehicle, ARRAY['owner','editor','viewer']) THEN
    RAISE EXCEPTION 'Unverified email has access';
  END IF;
  BEGIN
    PERFORM public.list_auto_access(vehicle);
    RAISE EXCEPTION 'Unassociated user could list access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';
  UPDATE auth.users SET email_confirmed_at = now() WHERE id = invited_user;
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE auto_id = vehicle AND profile_id = invited_profile
                   AND pending_email IS NULL AND access_level = 'editor') THEN
    RAISE EXCEPTION 'Verification did not claim the editor grant';
  END IF;
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT public.has_auto_access(vehicle, ARRAY['editor']) THEN
    RAISE EXCEPTION 'Claimed editor cannot access the auto';
  END IF;
  EXECUTE 'RESET ROLE';

  INSERT INTO auth.users(id, email, email_confirmed_at)
    VALUES (later_user, later_email, now()), (removed_user, removed_email, now());
  INSERT INTO public.profile(user_id) VALUES (later_user) RETURNING profile_id INTO later_profile;
  INSERT INTO public.profile(user_id) VALUES (removed_user);
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE auto_id = vehicle AND profile_id = later_profile AND access_level = 'viewer')
     OR EXISTS (SELECT 1 FROM public.profile_auto pa JOIN public.profile p USING (profile_id)
                WHERE pa.auto_id = vehicle AND p.user_id = removed_user) THEN
    RAISE EXCEPTION 'Profile creation did not honor pending and removed grants';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', later_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    PERFORM public.set_auto_access(vehicle, 'another@example.invalid', 'owner');
    RAISE EXCEPTION 'Viewer could grant access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';

  INSERT INTO auth.users(id, email, email_confirmed_at)
    VALUES (inactive_user, inactive_email, now());
  INSERT INTO public.profile(user_id, is_active)
    VALUES (inactive_user, false) RETURNING profile_id INTO inactive_profile;
  PERFORM set_config('request.jwt.claim.sub', owner_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.set_auto_access(vehicle, inactive_email, 'viewer');
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE auto_id = vehicle AND pending_email = inactive_email) THEN
    RAISE EXCEPTION 'Inactive profile claimed access';
  END IF;
  UPDATE public.profile SET is_active = true WHERE profile_id = inactive_profile;
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE auto_id = vehicle AND profile_id = inactive_profile AND access_level = 'viewer') THEN
    RAISE EXCEPTION 'Profile activation did not claim access';
  END IF;

  INSERT INTO auth.users(id, email, email_confirmed_at)
    VALUES (existing_user, existing_email, now());
  INSERT INTO public.profile(user_id) VALUES (existing_user) RETURNING profile_id INTO existing_profile;
  PERFORM set_config('request.jwt.claim.sub', owner_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM public.set_auto_access(vehicle, existing_email, 'viewer');
  PERFORM public.set_auto_access(vehicle, 'new-' || existing_email, 'owner');
  EXECUTE 'RESET ROLE';
  UPDATE auth.users SET email = 'new-' || existing_email WHERE id = existing_user;
  IF (SELECT count(*) FROM public.profile_auto WHERE auto_id = vehicle AND profile_id = existing_profile) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.profile_auto
                    WHERE auto_id = vehicle AND profile_id = existing_profile AND access_level = 'owner')
     OR EXISTS (SELECT 1 FROM public.profile_auto WHERE auto_id = vehicle AND pending_email = 'new-' || existing_email) THEN
    RAISE EXCEPTION 'Claiming another grant did not merge existing access';
  END IF;

  -- Simulate a grant inserted concurrently with profile creation.
  INSERT INTO public.profile_auto(auto_id, pending_email, access_level)
    VALUES (vehicle, later_email, 'editor');
  PERFORM set_config('request.jwt.claim.sub', later_user::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  IF NOT EXISTS (SELECT 1 FROM public.accessible_auto_ids(later_profile, false) WHERE auto_id = vehicle) THEN
    RAISE EXCEPTION 'Concurrent grant was not reconciled';
  END IF;
  EXECUTE 'RESET ROLE';
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE auto_id = vehicle AND profile_id = later_profile AND access_level = 'editor')
     OR EXISTS (SELECT 1 FROM public.profile_auto WHERE auto_id = vehicle AND pending_email = later_email) THEN
    RAISE EXCEPTION 'Reconciliation did not merge the concurrent grant';
  END IF;
END
$test$;
ROLLBACK;
