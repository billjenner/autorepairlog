-- Keep the owning profile associated with each auto, including existing autos.
ALTER TABLE public.profile_auto
  DROP CONSTRAINT IF EXISTS profile_auto_auto_id_fkey,
  ADD CONSTRAINT profile_auto_auto_id_fkey
    FOREIGN KEY (auto_id) REFERENCES public.auto(auto_id)
    ON DELETE CASCADE ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION public.sync_profile_auto_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND (OLD.profile_id IS DISTINCT FROM NEW.profile_id
          OR OLD.auto_id IS DISTINCT FROM NEW.auto_id) THEN
    DELETE FROM public.profile_auto
    WHERE profile_id = OLD.profile_id
      AND auto_id = OLD.auto_id
      AND access_level = 'owner';
  END IF;

  INSERT INTO public.profile_auto (profile_id, auto_id, access_level)
  VALUES (NEW.profile_id, NEW.auto_id, 'owner')
  ON CONFLICT (profile_id, auto_id) DO UPDATE
  SET access_level = 'owner';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auto_sync_profile_auto_owner ON public.auto;
CREATE TRIGGER auto_sync_profile_auto_owner
AFTER INSERT OR UPDATE ON public.auto
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_auto_owner();

REVOKE ALL ON FUNCTION public.sync_profile_auto_owner() FROM public, anon, authenticated;

INSERT INTO public.profile_auto (profile_id, auto_id, access_level)
SELECT profile_id, auto_id, 'owner'
FROM public.auto
ON CONFLICT (profile_id, auto_id) DO UPDATE
SET access_level = 'owner';
