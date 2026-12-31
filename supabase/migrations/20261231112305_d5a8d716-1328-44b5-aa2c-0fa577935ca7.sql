
-- 1) One small signature per account
CREATE TABLE public.user_signatures (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  image text NOT NULL CHECK (length(image) <= 27500 AND image ~ '^data:image/png;base64,[A-Za-z0-9+/]+=*$'),
  report_name text CHECK (length(report_name) <= 160),
  enabled boolean NOT NULL DEFAULT true,
  places text[] NOT NULL DEFAULT ARRAY['periodic','follow_up','encouragement','withdrawal','student_file']
    CHECK (places <@ ARRAY['periodic','follow_up','encouragement','withdrawal','student_file']),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_signatures TO authenticated;
GRANT ALL ON public.user_signatures TO service_role;
ALTER TABLE public.user_signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own signature only" ON public.user_signatures FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE TRIGGER update_user_signatures_updated_at BEFORE UPDATE ON public.user_signatures
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Name matching: the signature always belongs to the printed name
CREATE FUNCTION public.person_name_tokens(_name text) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT COALESCE(array_agg(t ORDER BY n), '{}')
  FROM unnest(string_to_array(trim(regexp_replace(
    regexp_replace(
      regexp_replace(
        translate(lower(COALESCE(_name, '')), 'أإآٱىة', 'اااايه'),
        '[\u064B-\u0652\u0640]', '', 'g'),
      '[\s./\\،,_()''"-]+', ' ', 'g'),
    '(^| )عبد ', '\1عبد', 'g')), ' ')) WITH ORDINALITY AS x(t, n)
  WHERE t <> '' AND t <> ALL (ARRAY['ا','د','استاذه','الاستاذه','معلمه','المعلمه','ابله','ms','mrs','miss','mr','dr','teacher'])
$$;

CREATE FUNCTION public.same_person_name(_a text, _b text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT cardinality(a) > 0 AND cardinality(b) > 0 AND (
    a = b OR (
      cardinality(a) >= 2 AND cardinality(b) >= 2
      AND a[1] = b[1] AND a[cardinality(a)] = b[cardinality(b)]
      AND (a <@ b OR b <@ a)
    ))
  FROM (SELECT public.person_name_tokens(_a) AS a, public.person_name_tokens(_b) AS b) t
$$;

CREATE FUNCTION public.classroom_signer(_classroom_id uuid, _name text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN count(*) = 1 THEN (array_agg(p.id))[1] END
  FROM public.profiles p
  LEFT JOIN public.user_signatures us ON us.user_id = p.id
  WHERE (public.is_classroom_teacher(p.id, _classroom_id) OR public.is_subject_teacher(p.id, _classroom_id))
    AND (public.same_person_name(p.full_name, _name) OR public.same_person_name(us.report_name, _name))
$$;

CREATE FUNCTION public.principal_signer(_name text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN count(*) = 1 THEN (array_agg(p.id))[1] END
  FROM public.profiles p
  LEFT JOIN public.user_signatures us ON us.user_id = p.id
  WHERE EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'principal')
    AND (public.same_person_name(p.full_name, _name) OR public.same_person_name(us.report_name, _name))
$$;

-- The school's principal when exactly one account holds the role.
CREATE FUNCTION public.current_principal() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN count(DISTINCT r.user_id) = 1 THEN (array_agg(r.user_id))[1] END
  FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id WHERE r.role = 'principal'
$$;

CREATE FUNCTION public.current_principal_name() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NULLIF(trim(full_name), '') FROM public.profiles WHERE id = public.current_principal()
$$;

-- 3) Reports remember who signed, so moving a teacher never empties old reports
ALTER TABLE public.periodic_reports
  ADD COLUMN teacher_ar_signer uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN teacher_en_signer uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN principal_signer uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX periodic_reports_teacher_ar_signer_idx ON public.periodic_reports (teacher_ar_signer);
CREATE INDEX periodic_reports_teacher_en_signer_idx ON public.periodic_reports (teacher_en_signer);
CREATE INDEX periodic_reports_principal_signer_idx ON public.periodic_reports (principal_signer);

ALTER TABLE public.periodic_reports DISABLE TRIGGER USER;
UPDATE public.periodic_reports SET
  teacher_ar_signer = public.classroom_signer(classroom_id, teacher_name_ar),
  teacher_en_signer = public.classroom_signer(classroom_id, teacher_name_en),
  principal_signer = public.principal_signer(principal_name)
WHERE true;
ALTER TABLE public.periodic_reports ENABLE TRIGGER USER;

-- Signers are always derived here; values sent by a client are ignored.
CREATE FUNCTION public.set_periodic_report_signers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.teacher_name_ar IS NOT DISTINCT FROM OLD.teacher_name_ar
     AND EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.teacher_ar_signer) THEN
    NEW.teacher_ar_signer := OLD.teacher_ar_signer;
  ELSE
    NEW.teacher_ar_signer := public.classroom_signer(NEW.classroom_id, NEW.teacher_name_ar);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.teacher_name_en IS NOT DISTINCT FROM OLD.teacher_name_en
     AND EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.teacher_en_signer) THEN
    NEW.teacher_en_signer := OLD.teacher_en_signer;
  ELSE
    NEW.teacher_en_signer := public.classroom_signer(NEW.classroom_id, NEW.teacher_name_en);
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.principal_name IS NOT DISTINCT FROM OLD.principal_name
     AND EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.principal_signer) THEN
    NEW.principal_signer := OLD.principal_signer;
  ELSE
    NEW.principal_signer := public.principal_signer(NEW.principal_name);
  END IF;
  RETURN NEW;
END;
$$;
-- Runs after set_periodic_report_classroom (alphabetical order).
CREATE TRIGGER set_periodic_report_signers BEFORE INSERT OR UPDATE ON public.periodic_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_periodic_report_signers();

-- 4) A guardian signs a report that was made visible
CREATE TABLE public.periodic_report_signoffs (
  report_id uuid PRIMARY KEY REFERENCES public.periodic_reports(id) ON DELETE CASCADE,
  parent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  signed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX periodic_report_signoffs_parent_id_idx ON public.periodic_report_signoffs (parent_id);
GRANT SELECT, DELETE ON public.periodic_report_signoffs TO authenticated;
GRANT INSERT (report_id, parent_id) ON public.periodic_report_signoffs TO authenticated;
GRANT ALL ON public.periodic_report_signoffs TO service_role;
ALTER TABLE public.periodic_report_signoffs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signoffs readable with the report" ON public.periodic_report_signoffs FOR SELECT TO authenticated
  USING (parent_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.periodic_reports r WHERE r.id = report_id));
CREATE POLICY "guardian signs own child visible report" ON public.periodic_report_signoffs FOR INSERT TO authenticated
  WITH CHECK (parent_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.periodic_reports r
    WHERE r.id = report_id AND r.published AND public.is_child_parent((SELECT auth.uid()), r.child_id)));
CREATE POLICY "guardian withdraws own signature" ON public.periodic_report_signoffs FOR DELETE TO authenticated
  USING (parent_id = (SELECT auth.uid()));

-- 5) Reading signatures: only inside a document the caller may open
CREATE FUNCTION public.signature_slot(_user_id uuid, _place text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN jsonb_build_object('state', 'no_account', 'image', NULL)
    ELSE COALESCE((
      SELECT CASE WHEN us.enabled AND _place = ANY (us.places)
        THEN jsonb_build_object('state', 'shown', 'image', us.image)
        ELSE jsonb_build_object('state', 'hidden', 'image', NULL) END
      FROM public.user_signatures us WHERE us.user_id = _user_id),
      jsonb_build_object('state', 'missing', 'image', NULL))
  END
$$;

CREATE FUNCTION public.periodic_report_signatures(_child_id uuid, _academic_year text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_classroom uuid := public.child_classroom_id(_child_id);
  v_staff boolean := COALESCE(public.can_write_classroom_curriculum(v_uid, v_classroom), false);
  v_periods jsonb;
  v_teachers jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (v_staff OR public.is_child_parent(v_uid, _child_id)) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT COALESCE(jsonb_object_agg(r.period, jsonb_build_object(
    'teacherAr', public.signature_slot(COALESCE(r.teacher_ar_signer, public.classroom_signer(r.classroom_id, r.teacher_name_ar)), 'periodic'),
    'teacherEn', public.signature_slot(COALESCE(r.teacher_en_signer, public.classroom_signer(r.classroom_id, r.teacher_name_en)), 'periodic'),
    'principal', public.signature_slot(COALESCE(r.principal_signer, public.principal_signer(r.principal_name)), 'periodic'),
    'parent', CASE WHEN s.report_id IS NOT NULL THEN
      public.signature_slot(s.parent_id, 'periodic') || jsonb_build_object('name', p.full_name, 'signedAt', s.signed_at) END
  )), '{}'::jsonb) INTO v_periods
  FROM public.periodic_reports r
  LEFT JOIN public.periodic_report_signoffs s ON s.report_id = r.id
  LEFT JOIN public.profiles p ON p.id = s.parent_id
  WHERE r.child_id = _child_id AND r.academic_year = _academic_year AND (v_staff OR r.published);

  IF v_staff THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('name', p.full_name, 'reportName', us.report_name) ORDER BY p.full_name), '[]'::jsonb)
      INTO v_teachers
    FROM public.profiles p LEFT JOIN public.user_signatures us ON us.user_id = p.id
    WHERE public.is_classroom_teacher(p.id, v_classroom) OR public.is_subject_teacher(p.id, v_classroom);
  END IF;

  RETURN jsonb_build_object('periods', v_periods, 'teachers', v_teachers,
    'principalName', CASE WHEN v_staff THEN public.current_principal_name() END);
END;
$$;

CREATE FUNCTION public.document_signatures(_place text, _classroom_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_staff boolean := COALESCE(public.is_school_staff(v_uid) OR public.can_write_classroom_curriculum(v_uid, _classroom_id), false);
  v_teacher uuid;
BEGIN
  IF _place NOT IN ('follow_up', 'encouragement', 'withdrawal', 'student_file') THEN
    RAISE EXCEPTION 'invalid_place';
  END IF;
  IF v_uid IS NULL OR NOT (v_staff OR (_place = 'follow_up'
      AND COALESCE(public.parent_has_child_in_classroom(v_uid, _classroom_id), false))) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  SELECT public.classroom_signer(c.id, c.teacher_name) INTO v_teacher
    FROM public.classrooms c WHERE c.id = _classroom_id;
  RETURN jsonb_build_object(
    'teacher', public.signature_slot(v_teacher, _place)
      || jsonb_build_object('name', (SELECT full_name FROM public.profiles WHERE id = v_teacher)),
    'principal', CASE WHEN v_staff THEN public.signature_slot(public.current_principal(), _place)
      || jsonb_build_object('name', public.current_principal_name()) END);
END;
$$;

REVOKE ALL ON FUNCTION public.classroom_signer(uuid, text), public.principal_signer(text), public.current_principal(),
  public.signature_slot(uuid, text), public.set_periodic_report_signers(), public.current_principal_name(),
  public.periodic_report_signatures(uuid, text), public.document_signatures(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.current_principal_name(), public.periodic_report_signatures(uuid, text),
  public.document_signatures(text, uuid) TO authenticated;
