CREATE OR REPLACE FUNCTION public.set_periodic_report_classroom()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.classroom_id := public.child_classroom_id(NEW.child_id);
  ELSIF NEW.classroom_id IS NULL AND OLD.classroom_id IS NOT NULL THEN
    -- The classroom itself is being deleted (ON DELETE SET NULL): leave it empty.
    RETURN NEW;
  ELSIF OLD.levels = '{}'::jsonb OR OLD.classroom_id IS NULL THEN
    NEW.classroom_id := public.child_classroom_id(NEW.child_id);
  ELSE
    NEW.classroom_id := OLD.classroom_id;
  END IF;
  RETURN NEW;
END;
$function$;