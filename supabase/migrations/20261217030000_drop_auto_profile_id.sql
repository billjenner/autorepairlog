-- Apply after the dependency-removal migration and matching app are deployed.
BEGIN;

ALTER TABLE public.auto DROP COLUMN profile_id;

NOTIFY pgrst, 'reload schema';
COMMIT;
