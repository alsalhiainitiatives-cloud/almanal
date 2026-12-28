CREATE TABLE public.periodic_template_sections (
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  period text NOT NULL CHECK (period IN ('t1p1','t1p2','t2p1','t2p2')),
  section_key text NOT NULL CHECK (char_length(section_key) BETWEEN 1 AND 60),
  title text NOT NULL,
  lang text NOT NULL CHECK (lang IN ('ar','en')),
  scale text NOT NULL CHECK (scale IN ('performance','growth')),
  sort_order integer NOT NULL DEFAULT 0,
  hidden boolean NOT NULL DEFAULT false,
  entries jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(entries) = 'array'),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (classroom_id, academic_year, period, section_key)
);

GRANT SELECT, INSERT, UPDATE ON public.periodic_template_sections TO authenticated;
GRANT ALL ON public.periodic_template_sections TO service_role;
ALTER TABLE public.periodic_template_sections ENABLE ROW LEVEL SECURITY;

-- The report keeps the classroom it was filled in, so later moves do not change its items.
ALTER TABLE public.periodic_reports
  ADD COLUMN classroom_id uuid REFERENCES public.classrooms(id) ON DELETE SET NULL;
CREATE INDEX periodic_reports_classroom_id_idx ON public.periodic_reports (classroom_id);

CREATE OR REPLACE FUNCTION public.set_periodic_report_classroom()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.classroom_id := public.child_classroom_id(NEW.child_id);
  ELSIF OLD.levels = '{}'::jsonb OR OLD.classroom_id IS NULL THEN
    NEW.classroom_id := COALESCE(public.child_classroom_id(NEW.child_id), OLD.classroom_id);
  ELSE
    NEW.classroom_id := OLD.classroom_id;
  END IF;
  RETURN NEW;
END;
$function$;

UPDATE public.periodic_reports SET classroom_id = public.child_classroom_id(child_id) WHERE classroom_id IS NULL;

CREATE TRIGGER set_periodic_report_classroom
BEFORE INSERT OR UPDATE ON public.periodic_reports
FOR EACH ROW EXECUTE FUNCTION public.set_periodic_report_classroom();

CREATE POLICY "report items readable by class staff and guardians of visible reports"
ON public.periodic_template_sections FOR SELECT TO authenticated
USING (
  public.can_write_classroom_curriculum((select auth.uid()), classroom_id)
  OR EXISTS (
    SELECT 1 FROM public.periodic_reports r
    WHERE r.classroom_id = periodic_template_sections.classroom_id
      AND r.published
      AND public.is_child_parent((select auth.uid()), r.child_id)
  )
);

CREATE POLICY "report items created by class staff"
ON public.periodic_template_sections FOR INSERT TO authenticated
WITH CHECK (public.can_write_classroom_curriculum((select auth.uid()), classroom_id));

CREATE POLICY "report items updated by class staff"
ON public.periodic_template_sections FOR UPDATE TO authenticated
USING (public.can_write_classroom_curriculum((select auth.uid()), classroom_id))
WITH CHECK (public.can_write_classroom_curriculum((select auth.uid()), classroom_id));

CREATE TRIGGER update_periodic_template_sections_updated_at
BEFORE UPDATE ON public.periodic_template_sections
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();