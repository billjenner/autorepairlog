CREATE OR REPLACE FUNCTION public.deactivate_auto(target_auto_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.auto WHERE auto_id = target_auto_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF NOT public.can_edit_shared_auto(target_auto_id) THEN
    RAISE EXCEPTION 'You do not have permission to delete this auto'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.auto SET is_active = false WHERE auto_id = target_auto_id;
  UPDATE public.profile SET default_auto_id = NULL WHERE default_auto_id = target_auto_id;
  DELETE FROM public.profile_auto WHERE auto_id = target_auto_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_auto(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_auto(bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';
