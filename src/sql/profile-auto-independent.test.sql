-- Run only against a disposable test database after 20261217020000_remove_auto_profile_dependencies.sql.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  user_a uuid := gen_random_uuid();
  user_b uuid := gen_random_uuid();
  profile_a bigint;
  profile_b bigint;
  legacy_auto bigint;
  created_auto bigint;
BEGIN
  INSERT INTO auth.users(id, email, email_confirmed_at)
  VALUES (user_a, user_a::text || '@example.invalid', now()),
         (user_b, user_b::text || '@example.invalid', now());
  INSERT INTO public.profile(user_id) VALUES (user_a) RETURNING profile_id INTO profile_a;
  INSERT INTO public.profile(user_id) VALUES (user_b) RETURNING profile_id INTO profile_b;
  INSERT INTO public.auto(profile_id, "isTemplate", make)
  VALUES (profile_a, false, 'Legacy') RETURNING auto_id INTO legacy_auto;
  INSERT INTO public.profile_auto(profile_id, auto_id, access_level)
  VALUES (profile_a, legacy_auto, 'owner'), (profile_b, legacy_auto, 'owner');

  PERFORM set_config('request.jwt.claim.sub', user_a::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT auto_id INTO created_auto FROM public.create_owned_auto(
    jsonb_build_object('profile_id', profile_a, 'isTemplate', false, 'make', 'New'));
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE profile_id = profile_a AND auto_id = created_auto AND access_level = 'owner')
     OR (SELECT profile_id FROM public.auto WHERE auto_id = created_auto) IS NOT NULL THEN
    RAISE EXCEPTION 'Auto creation did not use only the owner association';
  END IF;
  BEGIN
    INSERT INTO public.auto("isTemplate", make) VALUES (false, 'Unowned');
    RAISE EXCEPTION 'Direct insert created an unowned auto';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM public.set_auto_access(legacy_auto, user_a::text || '@example.invalid', NULL);
  EXECUTE 'RESET ROLE';

  IF (SELECT profile_id FROM public.auto WHERE auto_id = legacy_auto) <> profile_a THEN
    RAISE EXCEPTION 'Owner changes modified the legacy column';
  END IF;
  DELETE FROM public.profile WHERE profile_id = profile_a;
  IF NOT EXISTS (SELECT 1 FROM public.auto WHERE auto_id = legacy_auto AND profile_id IS NULL)
     OR EXISTS (SELECT 1 FROM public.auto WHERE auto_id = created_auto) THEN
    RAISE EXCEPTION 'Profile deletion did not follow association ownership';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', user_b::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
    PERFORM public.set_auto_access(legacy_auto, user_b::text || '@example.invalid', NULL);
    RAISE EXCEPTION 'Last owner could be removed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'Last owner could be removed' THEN RAISE; END IF;
  END;
  EXECUTE 'RESET ROLE';
END
$test$;

-- A no-CASCADE drop proves that the migrated database objects no longer depend on this column.
ALTER TABLE public.auto DROP COLUMN profile_id;

DO $test$
DECLARE
  user_id uuid := gen_random_uuid();
  owner_profile bigint;
  vehicle bigint;
BEGIN
  INSERT INTO auth.users(id, email, email_confirmed_at)
  VALUES (user_id, user_id::text || '@example.invalid', now());
  INSERT INTO public.profile(user_id) VALUES (user_id) RETURNING profile_id INTO owner_profile;
  PERFORM set_config('request.jwt.claim.sub', user_id::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT auto_id INTO vehicle FROM public.create_owned_auto(
    jsonb_build_object('profile_id', owner_profile, 'isTemplate', false, 'make', 'No legacy column'));
  IF NOT EXISTS (SELECT 1 FROM public.profile_auto
                 WHERE profile_id = owner_profile AND auto_id = vehicle AND access_level = 'owner') THEN
    RAISE EXCEPTION 'Auto creation failed without the legacy column';
  END IF;
  EXECUTE 'RESET ROLE';
END
$test$;
ROLLBACK;
