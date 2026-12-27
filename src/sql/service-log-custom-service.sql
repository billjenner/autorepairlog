INSERT INTO public.service(service_id, name, is_active)
VALUES (0, 'Custom service', false)
ON CONFLICT (service_id) DO NOTHING;

DROP POLICY IF EXISTS service_select ON public.service;
CREATE POLICY service_select ON public.service FOR SELECT TO authenticated
USING (
  service_id = 0
  OR EXISTS (
    SELECT 1
    FROM public.schedule s
    WHERE s.schedule_id = service.schedule_id
      AND public.can_view_shared_auto(s.auto_id)
  )
);

UPDATE public.service_log
SET service_id = 0
WHERE service_id IS NULL;

ALTER TABLE public.service_log
  ALTER COLUMN service_id SET NOT NULL;
