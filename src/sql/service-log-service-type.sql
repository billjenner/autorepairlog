-- Deploy before the application so service orders can save the service type.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'service_log'
      AND column_name = 'service_action'
  ) AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'service_log'
      AND column_name = 'service_type'
  ) THEN
    ALTER TABLE public.service_log RENAME COLUMN service_action TO service_type;
  ELSE
    ALTER TABLE public.service_log
      ADD COLUMN IF NOT EXISTS service_type TEXT
      CHECK (service_type IN ('I', 'R', 'S')) DEFAULT 'I';
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
