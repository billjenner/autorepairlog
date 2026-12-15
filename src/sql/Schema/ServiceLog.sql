create table public.service_log (
  service_log_id bigint generated always as identity not null,
  service_id bigint not null,
  service_order_id bigint not null,
  service_date timestamp with time zone not null default now(),
  service_miles integer not null,
  name text not null,
  description text null,
  notes text null,
  parts numeric(10, 2) not null default 0,
  labor numeric(10, 2) not null default 0,
  total_cost numeric(10, 2) not null default 0,
  created_date timestamp with time zone not null default now(),
  service_type text null default 'I'::text,
  constraint service_log_pkey primary key (service_log_id),
  constraint service_log_service_id_fkey foreign KEY (service_id) references service (service_id) on delete CASCADE,
  constraint service_log_service_order_id_fkey foreign KEY (service_order_id) references service_order (service_order_id) on delete CASCADE,
  constraint service_log_service_type_check check (
    (
      service_type = any (array['I'::text, 'R'::text, 'S'::text])
    )
  )
);

-- ============================================================
-- Updated RLS - see all records (not just my own)
-- ============================================================
-- SELECT
DROP POLICY IF EXISTS "Authenticated users can view all service orderss" ON public.service_log;

CREATE POLICY "Authenticated users can view all service orders"
ON public.service_log
FOR SELECT
TO authenticated
USING (true);

-- INSERT
DROP POLICY IF EXISTS "Authenticated users can insert all services" ON public.service_log;

CREATE POLICY "Authenticated users can insert all service orders"
ON public.service_log
FOR INSERT
TO authenticated
WITH CHECK (true);

-- UPDATE
DROP POLICY IF EXISTS "Authenticated users can update all services" ON public.service_log;

CREATE POLICY "Authenticated users can update all service orders"
ON public.service_log
FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

-- DELETE
DROP POLICY IF EXISTS "Authenticated users can delete all services" ON public.service_log;

CREATE POLICY "Authenticated users can delete all service orders"
ON public.service_log
FOR DELETE
TO authenticated
USING (true);