-- Deploy after profile-auto-cascade.sql and the profile_auto access migration.
-- Stored photo and invoice objects are not removed by database cascades.
CREATE OR REPLACE FUNCTION public.admin_delete_auto(target_auto_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Only administrators can permanently delete autos'
      USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.auto WHERE auto_id = target_auto_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public.profile SET default_auto_id = NULL WHERE default_auto_id = target_auto_id;
  DELETE FROM public.auto WHERE auto_id = target_auto_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_auto(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_auto(bigint) TO authenticated;
NOTIFY pgrst, 'reload schema';
