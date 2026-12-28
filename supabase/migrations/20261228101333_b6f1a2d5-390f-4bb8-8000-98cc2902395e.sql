ALTER POLICY "periodic reports readable by class staff and own guardian" ON public.periodic_reports USING (public.can_write_classroom_curriculum((select auth.uid()), public.child_classroom_id(child_id)) OR (published AND public.is_child_parent((select auth.uid()), child_id)));
ALTER POLICY "periodic reports created by class staff" ON public.periodic_reports WITH CHECK (public.can_write_classroom_curriculum((select auth.uid()), public.child_classroom_id(child_id)));
ALTER POLICY "periodic reports updated by class staff" ON public.periodic_reports USING (public.can_write_classroom_curriculum((select auth.uid()), public.child_classroom_id(child_id))) WITH CHECK (public.can_write_classroom_curriculum((select auth.uid()), public.child_classroom_id(child_id)));
DO $block$
DECLARE def text;
BEGIN
  SELECT pg_get_functiondef('public.claim_parent_invitation(text)'::regprocedure) INTO def;
  def := replace(def, 'SELECT a.parent_id INTO v_owner FROM public.applications a WHERE a.id = v_inv.application_id;', 'SELECT a.parent_id INTO v_owner FROM public.applications a WHERE a.id = v_inv.application_id FOR UPDATE;');
  def := replace(def, 'WHERE a.id = ANY(v_apps);', 'WHERE a.id = ANY(v_apps) AND (a.parent_id IS NULL OR a.parent_id = v_uid OR public.is_school_staff(a.parent_id) OR public.is_teacher(a.parent_id));');
  EXECUTE def;
END;
$block$;