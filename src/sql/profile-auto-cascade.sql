-- Deploy to existing databases. Hard deletes also delete dependent records.
BEGIN;

ALTER TABLE public.auto
  DROP CONSTRAINT IF EXISTS auto_profile_id_fkey,
  ADD CONSTRAINT auto_profile_id_fkey
    FOREIGN KEY (profile_id) REFERENCES public.profile(profile_id) ON DELETE CASCADE;

ALTER TABLE public.mileage
  DROP CONSTRAINT IF EXISTS mileage_auto_id_fkey,
  ADD CONSTRAINT mileage_auto_id_fkey
    FOREIGN KEY (auto_id) REFERENCES public.auto(auto_id) ON DELETE CASCADE;

ALTER TABLE public.fuel_log
  DROP CONSTRAINT IF EXISTS fuel_log_auto_id_fkey,
  ADD CONSTRAINT fuel_log_auto_id_fkey
    FOREIGN KEY (auto_id) REFERENCES public.auto(auto_id) ON DELETE CASCADE;

ALTER TABLE public.schedule
  DROP CONSTRAINT IF EXISTS schedule_auto_id_fkey,
  ADD CONSTRAINT schedule_auto_id_fkey
    FOREIGN KEY (auto_id) REFERENCES public.auto(auto_id) ON DELETE CASCADE;

ALTER TABLE public.service
  DROP CONSTRAINT IF EXISTS service_schedule_id_fkey,
  ADD CONSTRAINT service_schedule_id_fkey
    FOREIGN KEY (schedule_id) REFERENCES public.schedule(schedule_id) ON DELETE CASCADE;

ALTER TABLE public.service_order
  DROP CONSTRAINT IF EXISTS service_order_auto_id_fkey,
  ADD CONSTRAINT service_order_auto_id_fkey
    FOREIGN KEY (auto_id) REFERENCES public.auto(auto_id) ON DELETE CASCADE;

ALTER TABLE public.service_log
  DROP CONSTRAINT IF EXISTS service_log_service_id_fkey,
  ADD CONSTRAINT service_log_service_id_fkey
    FOREIGN KEY (service_id) REFERENCES public.service(service_id) ON DELETE CASCADE,
  DROP CONSTRAINT IF EXISTS service_log_service_order_id_fkey,
  ADD CONSTRAINT service_log_service_order_id_fkey
    FOREIGN KEY (service_order_id) REFERENCES public.service_order(service_order_id) ON DELETE CASCADE;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_profile_id_fkey,
  ADD CONSTRAINT notifications_profile_id_fkey
    FOREIGN KEY (profile_id) REFERENCES public.profile(profile_id) ON DELETE CASCADE,
  DROP CONSTRAINT IF EXISTS notifications_auto_id_fkey,
  ADD CONSTRAINT notifications_auto_id_fkey
    FOREIGN KEY (auto_id) REFERENCES public.auto(auto_id) ON DELETE CASCADE,
  DROP CONSTRAINT IF EXISTS notifications_service_id_fkey,
  ADD CONSTRAINT notifications_service_id_fkey
    FOREIGN KEY (service_id) REFERENCES public.service(service_id) ON DELETE CASCADE;

DO $check$
DECLARE
  blocking_constraint text;
BEGIN
  SELECT format('%s.%s', c.conrelid::regclass, c.conname)
  INTO blocking_constraint
  FROM pg_constraint c
  JOIN (VALUES
    ('public.auto', 'profile_id', 'public.profile'),
    ('public.mileage', 'auto_id', 'public.auto'),
    ('public.fuel_log', 'auto_id', 'public.auto'),
    ('public.schedule', 'auto_id', 'public.auto'),
    ('public.service', 'schedule_id', 'public.schedule'),
    ('public.service_order', 'auto_id', 'public.auto'),
    ('public.service_log', 'service_id', 'public.service'),
    ('public.service_log', 'service_order_id', 'public.service_order'),
    ('public.notifications', 'profile_id', 'public.profile'),
    ('public.notifications', 'auto_id', 'public.auto'),
    ('public.notifications', 'service_id', 'public.service')
  ) AS expected(child_table, child_column, parent_table)
    ON c.conrelid = expected.child_table::regclass
   AND c.confrelid = expected.parent_table::regclass
  JOIN pg_attribute a
    ON a.attrelid = c.conrelid AND a.attname = expected.child_column AND a.attnum = ANY(c.conkey)
  WHERE c.contype = 'f' AND c.confdeltype <> 'c'
  LIMIT 1;
  IF blocking_constraint IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected non-cascading foreign key: %. Review it before applying this migration.', blocking_constraint;
  END IF;
END
$check$;

COMMIT;

NOTIFY pgrst, 'reload schema';
