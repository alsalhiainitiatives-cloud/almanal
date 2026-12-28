/** Client-safe types and helpers for the half-year / annual Montessori report. */
import type { TriangleLevel } from "./assessments";
import type { TemplateSection } from "./periodic-sections";
import type { PeriodicItem, PeriodicSection } from "./periodic-template";

export const PERIODS = ["t1p1", "t1p2", "t2p1", "t2p2"] as const;
export type PeriodKey = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  t1p1: "الترم الأول / الفترة الأولى",
  t1p2: "الترم الأول / الفترة الثانية",
  t2p1: "الترم الثاني / الفترة الأولى",
  t2p2: "الترم الثاني / الفترة الثانية",
};

/** Same periods with the half-year / annual meaning spelled out for pickers. */
export const PERIOD_OPTION_LABELS: Record<PeriodKey, string> = {
  ...PERIOD_LABELS,
  t1p2: `${PERIOD_LABELS.t1p2} (نصف سنوي)`,
  t2p2: `${PERIOD_LABELS.t2p2} (سنوي)`,
};

/** From the school's own paper report; editable on every report. */
export const DEFAULT_PRINCIPAL_NAME = "دانية المسند";

export type PeriodicLevels = Record<string, TriangleLevel>;

export type PeriodicFields = {
  notesAr: string | null;
  notesEn: string | null;
  teacherNameAr: string | null;
  teacherNameEn: string | null;
  principalName: string | null;
  reportDate: string | null;
};

export const EMPTY_FIELDS: PeriodicFields = {
  notesAr: null,
  notesEn: null,
  teacherNameAr: null,
  teacherNameEn: null,
  principalName: null,
  reportDate: null,
};

export type PeriodicReport = PeriodicFields & {
  childId: string;
  /** Classroom whose activities this report shows: the one it was filled in. */
  classroomId: string;
  period: PeriodKey;
  levels: PeriodicLevels;
  published: boolean;
};

/** Everything the printable document needs. */
export type PeriodicDocumentData = {
  childName: string;
  childNameEn: string | null;
  classroomName: string;
  academicYear: string;
  period: PeriodKey;
  sections: PeriodicSection[];
  levels: PeriodicLevels;
  /** Notes of each period of the year that exists; the paper has four blocks. */
  notes: Partial<Record<PeriodKey, PeriodicFields>>;
};

export type PeriodicBoard = {
  classrooms: { id: string; nameAr: string; stageNameAr: string }[];
  selectedClassroomId: string | null;
  children: { id: string; nameAr: string; nameEn: string | null; studentNumber: string | null }[];
  /** Reports of the selected period. */
  reports: PeriodicReport[];
  /** Notes of the other periods of the same year, for the printed notes pages. */
  otherNotes: (PeriodicFields & { childId: string; period: PeriodKey })[];
  /** Report activities per classroom: the selected one, and any a child was filled in before moving. */
  templates: Record<string, TemplateSection[]>;
};

export type PeriodicPatch = { levels: PeriodicLevels; fields: Partial<PeriodicFields> };

export function mergePatch(previous: PeriodicPatch, next: PeriodicPatch): PeriodicPatch {
  return {
    levels: { ...previous.levels, ...next.levels },
    fields: { ...previous.fields, ...next.fields },
  };
}

/** Storage codes of one activity: one, or an Arabic + English pair. */
export function itemCodes(item: PeriodicItem): string[] {
  return item.bilingual ? [`${item.id}:ar`, `${item.id}:en`] : [item.id];
}

export function sectionCodes(section: PeriodicSection): string[] {
  return section.columns.flat().flatMap((entry) => ("heading" in entry ? [] : itemCodes(entry)));
}

/** How many of the given activities carry a level. */
export function filledCount(levels: PeriodicLevels, codes: string[]): number {
  return codes.filter((code) => (levels[code] ?? 0) > 0).length;
}

/** School year starting in August, e.g. "2026-2027". */
export function academicYearOf(date: Date): string {
  const start = date.getMonth() >= 7 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

/** The running school year and the two before it. */
export function academicYearOptions(date: Date): string[] {
  const start = Number(academicYearOf(date).slice(0, 4));
  return [start, start - 1, start - 2].map((year) => `${year}-${year + 1}`);
}

export function defaultPeriod(date: Date): PeriodKey {
  const month = date.getMonth() + 1;
  if (month >= 8 && month <= 10) return "t1p1";
  if (month >= 11 || month === 1) return "t1p2";
  if (month >= 2 && month <= 4) return "t2p1";
  return "t2p2";
}
