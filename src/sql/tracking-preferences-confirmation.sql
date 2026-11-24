-- Deploy before the application so onboarding can persist explicit confirmation.
ALTER TABLE public.profile
ADD COLUMN IF NOT EXISTS tracking_preferences_confirmed BOOLEAN NOT NULL DEFAULT FALSE;

NOTIFY pgrst, 'reload schema';
