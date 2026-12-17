-- Run against a test database after the dependency-removal migration and profile-auto-cascade.sql.
BEGIN;

DO $test$
DECLARE
  user_a uuid := gen_random_uuid();
  user_b uuid := gen_random_uuid();
  profile_a bigint;
  profile_b bigint;
  auto_a bigint;
  auto_b bigint;
  schedule_a bigint;
  service_a bigint;
  order_a bigint;
BEGIN
  INSERT INTO auth.users(id, email)
  VALUES (user_a, user_a::text || '@example.invalid'),
         (user_b, user_b::text || '@example.invalid');
  INSERT INTO public.profile(user_id) VALUES (user_a) RETURNING profile_id INTO profile_a;
  INSERT INTO public.profile(user_id) VALUES (user_b) RETURNING profile_id INTO profile_b;
  INSERT INTO public.auto DEFAULT VALUES RETURNING auto_id INTO auto_a;
  INSERT INTO public.auto DEFAULT VALUES RETURNING auto_id INTO auto_b;
  INSERT INTO public.profile_auto(profile_id, auto_id, access_level)
    VALUES (profile_a, auto_a, 'owner'), (profile_b, auto_b, 'owner');
  INSERT INTO public.mileage(auto_id, miles) VALUES (auto_a, 100), (auto_b, 200);
  INSERT INTO public.fuel_log(auto_id) VALUES (auto_a), (auto_b);
  INSERT INTO public.schedule(auto_id) VALUES (auto_a) RETURNING schedule_id INTO schedule_a;
  INSERT INTO public.service(schedule_id) VALUES (schedule_a) RETURNING service_id INTO service_a;
  INSERT INTO public.service_order(auto_id, shop_name)
    VALUES (auto_a, 'Test') RETURNING service_order_id INTO order_a;
  INSERT INTO public.service_log(service_id, service_order_id, service_miles, name)
    VALUES (service_a, order_a, 100, 'Test');
  INSERT INTO public.notifications(profile_id, auto_id, service_id)
    VALUES (profile_a, auto_a, service_a), (profile_a, NULL, NULL);

  DELETE FROM public.profile WHERE profile_id = profile_a;

  IF EXISTS (SELECT 1 FROM public.auto WHERE auto_id = auto_a)
    OR EXISTS (SELECT 1 FROM public.mileage WHERE auto_id = auto_a)
    OR EXISTS (SELECT 1 FROM public.fuel_log WHERE auto_id = auto_a)
    OR EXISTS (SELECT 1 FROM public.schedule WHERE schedule_id = schedule_a)
    OR EXISTS (SELECT 1 FROM public.service WHERE service_id = service_a)
    OR EXISTS (SELECT 1 FROM public.service_order WHERE service_order_id = order_a)
    OR EXISTS (SELECT 1 FROM public.service_log WHERE service_id = service_a)
    OR EXISTS (SELECT 1 FROM public.notifications WHERE profile_id = profile_a)
  THEN
    RAISE EXCEPTION 'Profile deletion left dependent records';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.auto WHERE auto_id = auto_b)
    OR NOT EXISTS (SELECT 1 FROM public.mileage WHERE auto_id = auto_b)
    OR NOT EXISTS (SELECT 1 FROM public.fuel_log WHERE auto_id = auto_b)
  THEN
    RAISE EXCEPTION 'Profile deletion affected another profile';
  END IF;
END
$test$;

ROLLBACK;
