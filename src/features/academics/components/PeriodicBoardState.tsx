/**
 * Shared state of the two screens that work on a classroom's half-year / annual
 * reports: filling them (التقييمات) and issuing them (التقارير الأكاديمية).
 */
import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { periodicBoard, periodicSetVisibility } from "@/lib/periodic.functions";
import {
  DEFAULT_PRINCIPAL_NAME,
  EMPTY_FIELDS,
  PERIODS,
  PERIOD_OPTION_LABELS,
  academicYearOf,
  academicYearOptions,
  defaultPeriod,
  filledCount,
  sectionCodes,
  type PeriodicDocumentData,
  type PeriodicReport,
  type PeriodKey,
} from "../periodic";
import { visibleSections } from "../periodic-sections";
import type { PeriodicSection } from "../periodic-template";

export function draftReport(
  childId: string,
  classroomId: string,
  period: PeriodKey,
): PeriodicReport {
  return {
    ...EMPTY_FIELDS,
    principalName: DEFAULT_PRINCIPAL_NAME,
    childId,
    classroomId,
    period,
    levels: {},
    published: false,
  };
}

const NO_SECTIONS: { sections: PeriodicSection[]; codes: string[] } = { sections: [], codes: [] };

export function usePeriodicBoard() {
  const load = useServerFn(periodicBoard);
  const [today] = useState(() => new Date());
  const [classroomId, setClassroomId] = useState<string | null>(null);
  const [academicYear, setAcademicYear] = useState(() => academicYearOf(today));
  const [period, setPeriod] = useState<PeriodKey>(() => defaultPeriod(today));

  const queryKey = useMemo(
    () => ["periodic-board", classroomId, academicYear, period],
    [classroomId, academicYear, period],
  );
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => load({ data: { classroomId, academicYear, period } }),
    // A refetch while an edit is still being saved would show the old value.
    refetchOnWindowFocus: false,
  });

  const selectedId = data?.selectedClassroomId ?? "";
  const templates = data?.templates;
  const layouts = useMemo(
    () =>
      new Map(
        Object.entries(templates ?? {}).map(([id, template]) => {
          const sections = visibleSections(template);
          return [id, { sections, codes: sections.flatMap(sectionCodes) }];
        }),
      ),
    [templates],
  );
  const reportByChild = useMemo(
    () => new Map((data?.reports ?? []).map((report) => [report.childId, report])),
    [data?.reports],
  );
  const reportOf = useCallback(
    (childId: string) => reportByChild.get(childId) ?? draftReport(childId, selectedId, period),
    [period, reportByChild, selectedId],
  );
  const layoutOf = (childId: string) =>
    layouts.get(reportOf(childId).classroomId) ?? layouts.get(selectedId) ?? NO_SECTIONS;

  const children = data?.children ?? [];
  const room = data?.classrooms.find((item) => item.id === selectedId);

  const documentFor = (childId: string): PeriodicDocumentData | null => {
    const child = children.find((item) => item.id === childId);
    if (!child || !data) return null;
    const report = reportOf(childId);
    const notes: PeriodicDocumentData["notes"] = { [period]: report };
    for (const other of data.otherNotes) {
      if (other.childId === childId) notes[other.period] = other;
    }
    return {
      childName: child.nameAr,
      childNameEn: child.nameEn,
      classroomName:
        data.classrooms.find((item) => item.id === report.classroomId)?.nameAr ??
        room?.nameAr ??
        "—",
      academicYear,
      period,
      sections: layoutOf(childId).sections,
      levels: report.levels,
      notes,
    };
  };

  return {
    today,
    period,
    setPeriod,
    academicYear,
    setAcademicYear,
    setClassroomId,
    selectedId,
    queryKey,
    data,
    isLoading,
    error,
    room,
    children,
    reportOf,
    hasReport: (childId: string) => reportByChild.has(childId),
    layoutOf,
    progressOf: (childId: string) => {
      const { codes } = layoutOf(childId);
      return { filled: filledCount(reportOf(childId).levels, codes), total: codes.length };
    },
    documentFor,
  };
}

export type PeriodicBoardState = ReturnType<typeof usePeriodicBoard>;

/** Shows or hides reports for guardians; `before` saves pending edits first. */
export function usePeriodicVisibility(board: PeriodicBoardState, before?: () => Promise<boolean>) {
  const setVisibility = useServerFn(periodicSetVisibility);
  const queryClient = useQueryClient();
  const { academicYear, period } = board;

  return useMutation({
    mutationFn: async (input: { childIds: string[]; visible: boolean }) => {
      if (before && !(await before())) {
        throw new Error("احفظي التعديلات أولًا ثم أعيدي المحاولة.");
      }
      return setVisibility({ data: { ...input, academicYear, period } });
    },
    onSuccess: async (result, input) => {
      toast.success(
        input.visible
          ? `أصبح ${result.changed} تقرير ظاهرًا لأولياء الأمور.`
          : `تم إخفاء ${result.changed} تقرير عن أولياء الأمور.`,
      );
      await queryClient.invalidateQueries({ queryKey: ["periodic-board"] });
    },
    onError: (e: Error) => toast.error(e.message || "تعذّر تغيير ظهور التقرير."),
  });
}

export function PeriodicFilters({ board }: { board: PeriodicBoardState }) {
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-3xl border border-border/60 bg-card p-4">
      <Picker
        label="الفصل"
        value={board.selectedId}
        onChange={board.setClassroomId}
        options={(board.data?.classrooms ?? []).map((item) => ({
          value: item.id,
          label: `${item.nameAr} — ${item.stageNameAr}`,
        }))}
      />
      <Picker
        label="الفترة"
        value={board.period}
        onChange={(value) => board.setPeriod(value as PeriodKey)}
        options={PERIODS.map((value) => ({ value, label: PERIOD_OPTION_LABELS[value] }))}
      />
      <Picker
        label="العام الدراسي"
        value={board.academicYear}
        onChange={board.setAcademicYear}
        options={academicYearOptions(board.today).map((value) => ({ value, label: value }))}
      />
    </div>
  );
}

export function Progress({ filled, total, exists }: { filled: number; total: number; exists: boolean }) {
  return (
    <div className="w-40">
      <p className="text-xs font-bold text-muted-foreground">
        {exists ? `${filled} من ${total}` : "لم يُنشأ بعد"}
      </p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${total ? Math.round((filled / total) * 100) : 0}%` }}
        />
      </div>
    </div>
  );
}

export function Picker({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="min-w-52 space-y-1.5">
      <p className="text-xs font-black text-muted-foreground">{label}</p>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function Message({ text }: { text: string }) {
  return (
    <p className="rounded-3xl border-2 border-dashed border-border/70 bg-card p-10 text-center text-sm font-black text-foreground">
      {text}
    </p>
  );
}
