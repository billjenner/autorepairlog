-- Run with psql against a test database with the profile_auto schema installed.
\set ON_ERROR_STOP on
BEGIN;

DROP TRIGGER IF EXISTS auto_sync_profile_auto_owner ON public.auto;

CREATE TEMP TABLE migration_test_ids (profile_id bigint, auto_id bigint);
DO $test$
DECLARE
  user_id uuid := gen_random_uuid();
  owner_id bigint;
  vehicle_id bigint;
BEGIN
  INSERT INTO auth.users(id, email)
  VALUES (user_id, user_id::text || '@example.invalid');
  INSERT INTO public.profile(user_id) VALUES (user_id) RETURNING profile_id INTO owner_id;
  INSERT INTO public.auto(profile_id, make)
  VALUES (owner_id, 'Migration test') RETURNING auto_id INTO vehicle_id;
  INSERT INTO migration_test_ids VALUES (owner_id, vehicle_id);
END
$test$;

\ir ../../supabase/migrations/20261217000000_sync_profile_auto_owner.sql
\ir ../../supabase/migrations/20261217000000_sync_profile_auto_owner.sql

DO $test$
BEGIN
  IF (SELECT count(*) FROM public.profile_auto pa
      JOIN migration_test_ids ids USING (profile_id, auto_id)
      WHERE pa.access_level = 'owner') <> 1 THEN
    RAISE EXCEPTION 'Migration did not backfill exactly one owner association';
  END IF;
END
$test$;

ROLLBACK;
