-- Run against a test database after Schema/profile_auto.sql.
BEGIN;

DO $test$
DECLARE
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  profile_a bigint;
  profile_b bigint;
  original_auto bigint;
  replacement_auto bigint;
BEGIN
  INSERT INTO auth.users(id, email)
  VALUES (owner_a, owner_a::text || '@example.invalid'),
         (owner_b, owner_b::text || '@example.invalid');
  INSERT INTO public.profile(user_id)
  VALUES (owner_a), (owner_b);

  SELECT profile_id INTO profile_a FROM public.profile WHERE user_id = owner_a;
  SELECT profile_id INTO profile_b FROM public.profile WHERE user_id = owner_b;

  INSERT INTO public.auto(profile_id, make)
  VALUES (profile_a, 'Test')
  RETURNING auto_id INTO original_auto;

  IF (SELECT count(*) FROM public.profile_auto
      WHERE profile_id = profile_a AND auto_id = original_auto AND access_level = 'owner') <> 1
  THEN
    RAISE EXCEPTION 'Auto insert did not create an owner association';
  END IF;

  DELETE FROM public.profile_auto
  WHERE profile_id = profile_a AND auto_id = original_auto;
  UPDATE public.auto
  SET make = 'Updated'
  WHERE auto_id = original_auto;

  IF (SELECT count(*) FROM public.profile_auto
      WHERE profile_id = profile_a AND auto_id = original_auto AND access_level = 'owner') <> 1
  THEN
    RAISE EXCEPTION 'Auto update did not restore the owner association';
  END IF;

  INSERT INTO public.profile_auto(profile_id, auto_id, access_level)
  VALUES (profile_b, original_auto, 'viewer');

  UPDATE public.auto
  SET profile_id = profile_b
  WHERE auto_id = original_auto;

  IF EXISTS (SELECT 1 FROM public.profile_auto
             WHERE profile_id = profile_a AND auto_id = original_auto)
     OR (SELECT count(*) FROM public.profile_auto
         WHERE profile_id = profile_b AND auto_id = original_auto AND access_level = 'owner') <> 1
  THEN
    RAISE EXCEPTION 'Auto profile update did not synchronize the owner association';
  END IF;

  replacement_auto := original_auto + 1000000000;
  UPDATE public.auto
  SET auto_id = replacement_auto
  WHERE auto_id = original_auto;

  IF EXISTS (SELECT 1 FROM public.profile_auto WHERE auto_id = original_auto)
     OR (SELECT count(*) FROM public.profile_auto
         WHERE profile_id = profile_b
           AND auto_id = replacement_auto
           AND access_level = 'owner') <> 1
  THEN
    RAISE EXCEPTION 'Auto id update did not synchronize the owner association';
  END IF;
END
$test$;

ROLLBACK;
