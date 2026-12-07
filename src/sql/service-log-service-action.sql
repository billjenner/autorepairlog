-- Deploy before the application so service orders can save the service type.
ALTER TABLE public.service_log
ADD COLUMN IF NOT EXISTS service_action TEXT
CHECK (service_action IN ('I', 'R', 'S')) DEFAULT 'I';

NOTIFY pgrst, 'reload schema';
