-- 1) Guardian invitations never expire
ALTER TABLE public.parent_invitations ALTER COLUMN expires_at SET DEFAULT (now() + interval '100 years');
UPDATE public.parent_invitations SET expires_at = now() + interval '100 years' WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.parent_invitation_preview(_token text)
RETURNS TABLE(child_name text, parent_name text, phone_tail text, siblings integer, status text, expired boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_inv public.parent_invitations%ROWTYPE;
BEGIN
  IF _token IS NULL OR length(trim(_token)) < 16 THEN
    RETURN;
  END IF;

  SELECT * INTO v_inv FROM public.parent_invitations i
  WHERE i.token = lower(trim(_token)) LIMIT 1;
  IF v_inv.id IS NULL THEN RETURN; END IF;

  RETURN QUERY
  SELECT
    COALESCE((SELECT c.name_ar FROM public.application_children c WHERE c.id = v_inv.child_id), 'الطالب'),
    v_inv.parent_name,
    right(regexp_replace(COALESCE(v_inv.parent_phone, ''), '[^0-9]', '', 'g'), 4),
    (SELECT count(*)::int FROM public.parent_invitations s
      WHERE s.status = 'pending'
        AND public.normalize_phone(s.parent_phone) = public.normalize_phone(v_inv.parent_phone)),
    v_inv.status,
    false;
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_parent_invitation(_token text)
RETURNS TABLE(linked integer, child_names text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_inv public.parent_invitations%ROWTYPE;
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_ids uuid[];
  v_apps uuid[];
  v_names text[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;

  SELECT * INTO v_inv FROM public.parent_invitations i
  WHERE i.token = lower(trim(COALESCE(_token, ''))) LIMIT 1;

  IF v_inv.id IS NULL THEN RAISE EXCEPTION 'invitation_not_found'; END IF;
  IF v_inv.status = 'revoked' THEN RAISE EXCEPTION 'invitation_revoked'; END IF;

  SELECT a.parent_id INTO v_owner FROM public.applications a WHERE a.id = v_inv.application_id;

  -- A permanent link must never move a child away from a guardian who already claimed it.
  IF v_owner IS DISTINCT FROM v_uid AND (
    v_inv.status = 'accepted'
    OR (v_owner IS NOT NULL AND NOT public.is_school_staff(v_owner) AND NOT public.is_teacher(v_owner))
  ) THEN
    RAISE EXCEPTION 'already_linked';
  END IF;

  SELECT COALESCE(array_agg(i.id), '{}'), COALESCE(array_agg(DISTINCT i.application_id), '{}')
  INTO v_ids, v_apps
  FROM public.parent_invitations i
  JOIN public.applications a ON a.id = i.application_id
  WHERE i.status = 'pending'
    AND (a.parent_id IS NULL OR a.parent_id = v_uid
         OR public.is_school_staff(a.parent_id) OR public.is_teacher(a.parent_id))
    AND (
      public.normalize_phone(i.parent_phone) = public.normalize_phone(v_inv.parent_phone)
      OR (
        v_inv.parent_national_id IS NOT NULL
        AND length(trim(v_inv.parent_national_id)) >= 8
        AND trim(i.parent_national_id) = trim(v_inv.parent_national_id)
      )
    );

  IF NOT (v_inv.application_id = ANY(v_apps)) THEN
    v_apps := v_apps || v_inv.application_id;
    v_ids := v_ids || v_inv.id;
  END IF;

  UPDATE public.applications a
  SET parent_id = v_uid, updated_at = now()
  WHERE a.id = ANY(v_apps);

  UPDATE public.parent_invitations i
  SET status = 'accepted', accepted_by = v_uid, accepted_at = COALESCE(i.accepted_at, now()), updated_at = now()
  WHERE i.id = ANY(v_ids);

  UPDATE public.profiles p
  SET full_name = COALESCE(NULLIF(trim(p.full_name), ''), v_inv.parent_name),
      phone = COALESCE(NULLIF(trim(p.phone), ''), v_inv.parent_phone),
      updated_at = now()
  WHERE p.id = v_uid;

  SELECT COALESCE(array_agg(c.name_ar ORDER BY c.name_ar), '{}') INTO v_names
  FROM public.application_children c WHERE c.application_id = ANY(v_apps);

  RETURN QUERY SELECT COALESCE(array_length(v_names, 1), 0), v_names;
END;
$function$;

-- 2) Periodic (half-year / annual) Montessori reports
CREATE TABLE public.periodic_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.application_children(id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  period text NOT NULL CHECK (period IN ('t1p1','t1p2','t2p1','t2p2')),
  levels jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes_ar text,
  notes_en text,
  teacher_name_ar text,
  teacher_name_en text,
  principal_name text,
  report_date date,
  published boolean NOT NULL DEFAULT false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (child_id, academic_year, period)
);

GRANT SELECT, INSERT, UPDATE ON public.periodic_reports TO authenticated;
GRANT ALL ON public.periodic_reports TO service_role;

ALTER TABLE public.periodic_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "periodic reports readable by class staff and own guardian"
ON public.periodic_reports FOR SELECT TO authenticated
USING (
  public.can_write_classroom_curriculum(auth.uid(), public.child_classroom_id(child_id))
  OR (published AND public.is_child_parent(auth.uid(), child_id))
);

CREATE POLICY "periodic reports created by class staff"
ON public.periodic_reports FOR INSERT TO authenticated
WITH CHECK (public.can_write_classroom_curriculum(auth.uid(), public.child_classroom_id(child_id)));

CREATE POLICY "periodic reports updated by class staff"
ON public.periodic_reports FOR UPDATE TO authenticated
USING (public.can_write_classroom_curriculum(auth.uid(), public.child_classroom_id(child_id)))
WITH CHECK (public.can_write_classroom_curriculum(auth.uid(), public.child_classroom_id(child_id)));

CREATE TRIGGER update_periodic_reports_updated_at
BEFORE UPDATE ON public.periodic_reports
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Merges a small patch atomically, so two teachers can fill the same report together.
CREATE OR REPLACE FUNCTION public.save_periodic_report(
  _child_id uuid, _academic_year text, _period text, _levels jsonb, _fields jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_levels jsonb := COALESCE(_levels, '{}'::jsonb);
  v_fields jsonb := COALESCE(_fields, '{}'::jsonb);
  v_cleared text[];
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(v_levels) e WHERE e.value NOT IN ('0'::jsonb,'1'::jsonb,'2'::jsonb,'3'::jsonb)) THEN
    RAISE EXCEPTION 'invalid_level';
  END IF;
  SELECT COALESCE(array_agg(e.key), '{}') INTO v_cleared FROM jsonb_each(v_levels) e WHERE e.value = '0'::jsonb;

  INSERT INTO public.periodic_reports AS t (
    child_id, academic_year, period, levels, notes_ar, notes_en, teacher_name_ar, teacher_name_en,
    principal_name, report_date, created_by, updated_by
  ) VALUES (
    _child_id, _academic_year, _period, v_levels - v_cleared,
    NULLIF(trim(v_fields->>'notes_ar'), ''), NULLIF(trim(v_fields->>'notes_en'), ''),
    NULLIF(trim(v_fields->>'teacher_name_ar'), ''), NULLIF(trim(v_fields->>'teacher_name_en'), ''),
    NULLIF(trim(v_fields->>'principal_name'), ''), NULLIF(v_fields->>'report_date', '')::date,
    auth.uid(), auth.uid()
  )
  ON CONFLICT (child_id, academic_year, period) DO UPDATE SET
    levels = (t.levels || v_levels) - v_cleared,
    notes_ar = CASE WHEN v_fields ? 'notes_ar' THEN EXCLUDED.notes_ar ELSE t.notes_ar END,
    notes_en = CASE WHEN v_fields ? 'notes_en' THEN EXCLUDED.notes_en ELSE t.notes_en END,
    teacher_name_ar = CASE WHEN v_fields ? 'teacher_name_ar' THEN EXCLUDED.teacher_name_ar ELSE t.teacher_name_ar END,
    teacher_name_en = CASE WHEN v_fields ? 'teacher_name_en' THEN EXCLUDED.teacher_name_en ELSE t.teacher_name_en END,
    principal_name = CASE WHEN v_fields ? 'principal_name' THEN EXCLUDED.principal_name ELSE t.principal_name END,
    report_date = CASE WHEN v_fields ? 'report_date' THEN EXCLUDED.report_date ELSE t.report_date END,
    updated_by = auth.uid()
  RETURNING t.id INTO v_id;
  RETURN v_id;
END;
$function$;

-- Copies levels into the target period: fills blanks only, never overwrites, never touches visible reports.
CREATE OR REPLACE FUNCTION public.clone_periodic_reports(
  _child_ids uuid[], _academic_year text, _source_period text, _target_period text, _source_child uuid DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
  INSERT INTO public.periodic_reports AS t (child_id, academic_year, period, levels, created_by, updated_by)
  SELECT c.child_id, _academic_year, _target_period, s.levels, auth.uid(), auth.uid()
  FROM (SELECT DISTINCT unnest(_child_ids) AS child_id) c
  JOIN public.periodic_reports s
    ON s.child_id = COALESCE(_source_child, c.child_id)
   AND s.academic_year = _academic_year AND s.period = _source_period
  WHERE NOT (s.child_id = c.child_id AND _source_period = _target_period)
  ON CONFLICT (child_id, academic_year, period) DO UPDATE SET
    levels = EXCLUDED.levels || t.levels,
    updated_by = auth.uid()
  WHERE NOT t.published;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_periodic_report(uuid, text, text, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clone_periodic_reports(uuid[], text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_periodic_report(uuid, text, text, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clone_periodic_reports(uuid[], text, text, text, uuid) TO authenticated;