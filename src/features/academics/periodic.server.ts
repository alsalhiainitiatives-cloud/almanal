/**
 * Server-only service for the half-year / annual Montessori report.
 *
 * Runs as the signed-in user: RLS on `periodic_reports` lets a child's class
 * teachers and school staff write, and a guardian read only published reports.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { TriangleLevel } from "./assessments";
import {
  DEFAULT_PRINCIPAL_NAME,
  type PeriodicBoard,
  type PeriodicDocumentData,
  type PeriodicFields,
  type PeriodicLevels,
  type PeriodicPatch,
  type PeriodKey,
} from "./periodic";

type Db = SupabaseClient<Database>;

const NOTE_COLUMNS =
  "child_id, period, notes_ar, notes_en, teacher_name_ar, teacher_name_en, principal_name, report_date";

type NoteRow = {
  child_id: string;
  period: string;
  notes_ar: string | null;
  notes_en: string | null;
  teacher_name_ar: string | null;
  teacher_name_en: string | null;
  principal_name: string | null;
  report_date: string | null;
};

function fieldsOf(row: NoteRow): PeriodicFields {
  return {
    notesAr: row.notes_ar,
    notesEn: row.notes_en,
    teacherNameAr: row.teacher_name_ar,
    teacherNameEn: row.teacher_name_en,
    principalName: row.principal_name,
    reportDate: row.report_date,
  };
}

function levelsOf(raw: unknown): PeriodicLevels {
  const levels: PeriodicLevels = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return levels;
  for (const [code, value] of Object.entries(raw)) {
    if (value === 1 || value === 2 || value === 3) levels[code] = value as TriangleLevel;
  }
  return levels;
}

function fail(message: string, error: unknown): never {
  console.error("[periodic-reports]", message, error);
  throw new Error(message);
}

/** Classrooms the signed-in user may report on: all for staff, own for teachers. */
async function reachableClassrooms(supabase: Db, userId: string) {
  const { data: staff } = await supabase.rpc("is_school_staff", { _user_id: userId });
  let query = supabase
    .from("classrooms")
    .select("id, name_ar, teacher_name, stages(name_ar)")
    .eq("is_active", true)
    .order("sort_order");

  if (!staff) {
    const [{ data: homerooms }, { data: subjects }] = await Promise.all([
      supabase.from("teacher_classrooms").select("classroom_id").eq("teacher_id", userId),
      supabase.from("teacher_subjects").select("subjects(classroom_id)").eq("teacher_id", userId),
    ]);
    const subjectRooms = (subjects ?? []) as unknown as {
      subjects: { classroom_id: string | null } | null;
    }[];
    const ids = [
      ...new Set([
        ...(homerooms ?? []).map((row) => row.classroom_id),
        ...subjectRooms.map((row) => row.subjects?.classroom_id),
      ]),
    ].filter((id): id is string => Boolean(id));
    if (!ids.length) return [];
    query = query.in("id", ids);
  }

  const { data, error } = await query;
  if (error) fail("تعذّر تحميل الفصول.", error);
  return (data ?? []) as unknown as {
    id: string;
    name_ar: string;
    teacher_name: string | null;
    stages: { name_ar: string } | null;
  }[];
}

export async function getPeriodicBoard(
  supabase: Db,
  userId: string,
  input: { classroomId?: string | null; academicYear: string; period: PeriodKey },
): Promise<PeriodicBoard> {
  const rooms = await reachableClassrooms(supabase, userId);
  const classrooms = rooms.map((room) => ({
    id: room.id,
    nameAr: room.name_ar,
    stageNameAr: room.stages?.name_ar ?? "—",
  }));
  const selected =
    classrooms.find((room) => room.id === input.classroomId)?.id ?? classrooms[0]?.id ?? null;
  const empty: PeriodicBoard = {
    classrooms,
    selectedClassroomId: selected,
    children: [],
    reports: [],
    otherNotes: [],
  };
  if (!selected) return empty;

  const { data: kids, error: kidsError } = await supabase.rpc("classroom_enrolled_children", {
    _classroom_id: selected,
  });
  if (kidsError) fail("تعذّر تحميل أطفال الفصل.", kidsError);
  const ids = (kids ?? []).map((kid) => kid.id);
  if (!ids.length) return empty;

  const [current, others, names] = await Promise.all([
    supabase
      .from("periodic_reports")
      .select(`${NOTE_COLUMNS}, levels, published`)
      .in("child_id", ids)
      .eq("academic_year", input.academicYear)
      .eq("period", input.period),
    supabase
      .from("periodic_reports")
      .select(NOTE_COLUMNS)
      .in("child_id", ids)
      .eq("academic_year", input.academicYear)
      .neq("period", input.period),
    // Subject teachers may not read this table; the Arabic name is used then.
    supabase.from("application_children").select("id, name_en").in("id", ids),
  ]);
  if (current.error) fail("تعذّر تحميل التقارير.", current.error);
  if (others.error) fail("تعذّر تحميل التقارير.", others.error);
  const nameEn = new Map((names.data ?? []).map((row) => [row.id, row.name_en]));

  return {
    ...empty,
    children: (kids ?? []).map((kid) => ({
      id: kid.id,
      nameAr: kid.name_ar,
      nameEn: nameEn.get(kid.id) ?? null,
      studentNumber: kid.student_number,
    })),
    reports: (current.data ?? []).map((row) => ({
      ...fieldsOf(row),
      childId: row.child_id,
      period: row.period as PeriodKey,
      levels: levelsOf(row.levels),
      published: row.published,
    })),
    otherNotes: (others.data ?? []).map((row) => ({
      ...fieldsOf(row),
      childId: row.child_id,
      period: row.period as PeriodKey,
    })),
  };
}

const FIELD_COLUMNS: Record<keyof PeriodicFields, string> = {
  notesAr: "notes_ar",
  notesEn: "notes_en",
  teacherNameAr: "teacher_name_ar",
  teacherNameEn: "teacher_name_en",
  principalName: "principal_name",
  reportDate: "report_date",
};

export async function savePeriodicPatch(
  supabase: Db,
  input: { childId: string; academicYear: string; period: PeriodKey } & PeriodicPatch,
) {
  const fields: Record<string, string | null> = {};
  for (const key of Object.keys(FIELD_COLUMNS) as (keyof PeriodicFields)[]) {
    if (input.fields[key] !== undefined) fields[FIELD_COLUMNS[key]] = input.fields[key] ?? null;
  }
  const { error } = await supabase.rpc("save_periodic_report", {
    _child_id: input.childId,
    _academic_year: input.academicYear,
    _period: input.period,
    _levels: input.levels,
    _fields: fields,
  });
  if (error) fail("تعذّر حفظ التقرير.", error);
  return { ok: true as const };
}

/** Creates empty reports for every enrolled child who has none yet. */
export async function createPeriodicReports(
  supabase: Db,
  userId: string,
  input: { classroomId: string | null; academicYear: string; period: PeriodKey },
) {
  const rooms = (await reachableClassrooms(supabase, userId)).filter(
    (room) => !input.classroomId || room.id === input.classroomId,
  );
  const perRoom = await Promise.all(
    rooms.map(async (room) => {
      const { data, error } = await supabase.rpc("classroom_enrolled_children", {
        _classroom_id: room.id,
      });
      if (error) fail("تعذّر تحميل أطفال الفصل.", error);
      return (data ?? []).map((kid) => ({
        child_id: kid.id,
        academic_year: input.academicYear,
        period: input.period,
        teacher_name_ar: room.teacher_name,
        principal_name: DEFAULT_PRINCIPAL_NAME,
        created_by: userId,
        updated_by: userId,
      }));
    }),
  );
  const rows = perRoom.flat();
  if (!rows.length) return { created: 0, total: 0 };

  const { data, error } = await supabase
    .from("periodic_reports")
    .upsert(rows, { onConflict: "child_id,academic_year,period", ignoreDuplicates: true })
    .select("id");
  if (error) fail("تعذّر إنشاء التقارير.", error);
  return { created: data?.length ?? 0, total: rows.length };
}

export async function clonePeriodicReports(
  supabase: Db,
  input: {
    childIds: string[];
    academicYear: string;
    sourcePeriod: PeriodKey;
    targetPeriod: PeriodKey;
    sourceChildId: string | null;
  },
) {
  const { data, error } = await supabase.rpc("clone_periodic_reports", {
    _child_ids: input.childIds,
    _academic_year: input.academicYear,
    _source_period: input.sourcePeriod,
    _target_period: input.targetPeriod,
    ...(input.sourceChildId ? { _source_child: input.sourceChildId } : {}),
  });
  if (error) fail("تعذّر استنساخ التقارير.", error);
  return { cloned: data ?? 0 };
}

/** Shows or hides reports for guardians. Empty reports are never shown. */
export async function setPeriodicVisibility(
  supabase: Db,
  userId: string,
  input: { childIds: string[]; academicYear: string; period: PeriodKey; visible: boolean },
) {
  let query = supabase
    .from("periodic_reports")
    .update({ published: input.visible, updated_by: userId })
    .in("child_id", input.childIds)
    .eq("academic_year", input.academicYear)
    .eq("period", input.period)
    .eq("published", !input.visible);
  if (input.visible) query = query.neq("levels", "{}");
  const { data, error } = await query.select("id");
  if (error) fail("تعذّر تغيير ظهور التقرير.", error);
  return { changed: data?.length ?? 0 };
}

/** Published reports of the signed-in guardian's own children, newest period first. */
export async function getParentPeriodicReports(
  supabase: Db,
  userId: string,
): Promise<PeriodicDocumentData[]> {
  const { data: kids, error: kidsError } = await supabase
    .from("application_children")
    .select(
      "id, name_ar, name_en, classrooms:application_children_classroom_id_fkey (name_ar), applications!inner (parent_id, status)",
    )
    .eq("applications.parent_id", userId)
    .eq("applications.status", "approved")
    .is("withdrawn_at", null)
    .order("name_ar")
    .limit(50);
  if (kidsError) fail("تعذّر تحميل التقارير.", kidsError);
  const children = (kids ?? []) as unknown as {
    id: string;
    name_ar: string;
    name_en: string | null;
    classrooms: { name_ar: string } | null;
  }[];
  if (!children.length) return [];

  const { data: rows, error } = await supabase
    .from("periodic_reports")
    .select(`${NOTE_COLUMNS}, academic_year, levels`)
    .in(
      "child_id",
      children.map((child) => child.id),
    )
    .eq("published", true)
    .order("academic_year", { ascending: false })
    .order("period", { ascending: false });
  if (error) fail("تعذّر تحميل التقارير.", error);

  return (rows ?? []).flatMap((row) => {
    const child = children.find((kid) => kid.id === row.child_id);
    if (!child) return [];
    const notes: PeriodicDocumentData["notes"] = {};
    for (const other of rows ?? []) {
      // The paper lists notes up to the period being read.
      if (
        other.child_id === row.child_id &&
        other.academic_year === row.academic_year &&
        other.period <= row.period
      ) {
        notes[other.period as PeriodKey] = fieldsOf(other);
      }
    }
    return [
      {
        childName: child.name_ar,
        childNameEn: child.name_en,
        classroomName: child.classrooms?.name_ar ?? "—",
        academicYear: row.academic_year,
        period: row.period as PeriodKey,
        levels: levelsOf(row.levels),
        notes,
      },
    ];
  });
}
