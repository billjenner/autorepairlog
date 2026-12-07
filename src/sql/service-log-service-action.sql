-- Deploy before the application so service orders can save the service type.
ALTER TABLE public.service_log
ADD COLUMN IF NOT EXISTS type TEXT
CHECK (type IN ('I', 'R', 'S')) DEFAULT 'I';

NOTIFY pgrst, 'reload schema';
