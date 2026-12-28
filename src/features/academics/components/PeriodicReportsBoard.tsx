/**
 * Half-year / annual reports of one classroom: create, clone, fill, show to
 * guardians and print.
 */
import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Eye, EyeOff, FilePlus2, Loader2, Pencil, Printer } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  ALL_CODES,
  DEFAULT_PRINCIPAL_NAME,
  EMPTY_FIELDS,
  PERIODS,
  PERIOD_OPTION_LABELS,
  academicYearOf,
  academicYearOptions,
  defaultPeriod,
  filledCount,
  mergePatch,
  type PeriodicBoard,
  type PeriodicDocumentData,
  type PeriodicPatch,
  type PeriodicReport,
  type PeriodKey,
} from "../periodic";
import {
  periodicBoard,
  periodicClone,
  periodicCreate,
  periodicSave,
  periodicSetVisibility,
} from "@/lib/periodic.functions";
import { useAutoSaver } from "../use-auto-saver";
import type { Shape } from "./EvaluationShapes";
import { PeriodicReportEditor } from "./PeriodicReportEditor";
import { PeriodicReportPrint } from "./PeriodicReportPrint";

type Save = PeriodicPatch & { childId: string; academicYear: string; period: PeriodKey };

const mergeSave = (previous: Save, next: Save): Save => ({ ...next, ...mergePatch(previous, next) });

const FROM_PERIOD = "period";

function draftReport(childId: string, period: PeriodKey): PeriodicReport {
  return {
    ...EMPTY_FIELDS,
    principalName: DEFAULT_PRINCIPAL_NAME,
    childId,
    period,
    levels: {},
    published: false,
  };
}

export function PeriodicReportsBoard() {
  const load = useServerFn(periodicBoard);
  const save = useServerFn(periodicSave);
  const create = useServerFn(periodicCreate);
  const setVisibility = useServerFn(periodicSetVisibility);
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const [today] = useState(() => new Date());
  const [classroomId, setClassroomId] = useState<string | null>(null);
  const [academicYear, setAcademicYear] = useState(() => academicYearOf(today));
  const [period, setPeriod] = useState<PeriodKey>(() => defaultPeriod(today));
  const [childId, setChildId] = useState<string | null>(null);
  const [printChildId, setPrintChildId] = useState<string | null>(null);
  const [cloneOpen, setCloneOpen] = useState(false);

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

  const { saver, status } = useAutoSaver<Save>((value) => save({ data: value }), mergeSave);

  const refresh = async () => {
    await saver.flush();
    await queryClient.invalidateQueries({ queryKey: ["periodic-board"] });
  };

  const edit = useCallback(
    (target: string, change: (report: PeriodicReport) => PeriodicPatch) => {
      const board = queryClient.getQueryData<PeriodicBoard>(queryKey);
      if (!board) return;
      const existing = board.reports.find((report) => report.childId === target);
      const base = existing ?? draftReport(target, period);
      const patch = change(base);
      const next: PeriodicReport = {
        ...base,
        ...patch.fields,
        levels: { ...base.levels, ...patch.levels },
      };
      queryClient.setQueryData<PeriodicBoard>(queryKey, {
        ...board,
        reports: existing
          ? board.reports.map((report) => (report === existing ? next : report))
          : [...board.reports, next],
      });
      saver.schedule(`${target}|${academicYear}|${period}`, {
        childId: target,
        academicYear,
        period,
        levels: patch.levels,
        // The first edit of a new report also stores its prefilled names.
        fields: existing ? patch.fields : { principalName: base.principalName, ...patch.fields },
      });
    },
    [academicYear, period, queryClient, queryKey, saver],
  );

  const selectLevel = useCallback(
    (code: string, shape: Shape) => {
      if (!childId) return;
      edit(childId, (report) => ({
        levels: { [code]: report.levels[code] === shape ? 0 : shape },
        fields: {},
      }));
    },
    [childId, edit],
  );

  const createMutation = useMutation({
    mutationFn: (scope: string | null) =>
      create({ data: { classroomId: scope, academicYear, period } }),
    onSuccess: async (result) => {
      toast.success(
        result.created
          ? `تم إنشاء ${result.created} تقرير.`
          : "التقارير منشأة مسبقًا لجميع الأطفال.",
      );
      await refresh();
    },
    onError: (e: Error) => toast.error(e.message || "تعذّر إنشاء التقارير."),
  });

  const visibilityMutation = useMutation({
    mutationFn: async (input: { childIds: string[]; visible: boolean }) => {
      if (!(await saver.flush())) throw new Error("احفظي التعديلات أولًا ثم أعيدي المحاولة.");
      return setVisibility({ data: { ...input, academicYear, period } });
    },
    onSuccess: async (result, input) => {
      toast.success(
        input.visible
          ? `أصبح ${result.changed} تقرير ظاهرًا لأولياء الأمور.`
          : `تم إخفاء ${result.changed} تقرير عن أولياء الأمور.`,
      );
      await refresh();
    },
    onError: (e: Error) => toast.error(e.message || "تعذّر تغيير ظهور التقرير."),
  });

  if (error) {
    return <Message text={error instanceof Error ? error.message : "تعذّر تحميل التقارير."} />;
  }

  const children = data?.children ?? [];
  const reportByChild = new Map((data?.reports ?? []).map((report) => [report.childId, report]));
  const room = data?.classrooms.find((item) => item.id === data.selectedClassroomId);
  const childIndex = children.findIndex((child) => child.id === childId);
  const child = children[childIndex];
  const previousChild = children[childIndex - 1];
  const nextChild = children[childIndex + 1];
  const visibleCount = children.filter((item) => reportByChild.get(item.id)?.published).length;

  const documentFor = (target: string): PeriodicDocumentData | null => {
    const kid = children.find((item) => item.id === target);
    if (!kid || !data) return null;
    const report = reportByChild.get(target) ?? draftReport(target, period);
    const notes: PeriodicDocumentData["notes"] = { [period]: report };
    for (const other of data.otherNotes) {
      if (other.childId === target) notes[other.period] = other;
    }
    return {
      childName: kid.nameAr,
      childNameEn: kid.nameEn,
      classroomName: room?.nameAr ?? "—",
      academicYear,
      period,
      levels: report.levels,
      notes,
    };
  };
  const printed = printChildId ? documentFor(printChildId) : null;

  const changeBulkVisibility = async (visible: boolean) => {
    const ok = await confirm({
      title: visible ? "إظهار تقارير الفصل لأولياء الأمور؟" : "إخفاء تقارير الفصل عن أولياء الأمور؟",
      description: visible
        ? "سيرى كل ولي أمر تقرير طفله فقط. التقارير الفارغة تبقى مخفية."
        : "لن يتمكن أولياء الأمور من فتح تقارير هذه الفترة حتى تظهريها مرة أخرى.",
      confirmLabel: visible ? "إظهار" : "إخفاء",
    });
    if (ok) visibilityMutation.mutate({ childIds: children.map((item) => item.id), visible });
  };

  return (
    <div className="space-y-4">
      {child ? (
        <PeriodicReportEditor
          key={child.id}
          childName={child.nameAr}
          subtitle={`${room?.nameAr ?? ""} · ${PERIOD_OPTION_LABELS[period]} · ${academicYear}`}
          report={reportByChild.get(child.id) ?? draftReport(child.id, period)}
          status={status}
          onRetry={() => void saver.flush()}
          onSelect={selectLevel}
          onFields={(fields) => edit(child.id, () => ({ levels: {}, fields }))}
          onVisibility={(visible) => visibilityMutation.mutate({ childIds: [child.id], visible })}
          visibilityPending={visibilityMutation.isPending}
          onPrint={() => setPrintChildId(child.id)}
          onBack={() => setChildId(null)}
          onPrevious={previousChild ? () => setChildId(previousChild.id) : null}
          onNext={nextChild ? () => setChildId(nextChild.id) : null}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-3xl border border-border/60 bg-card p-4">
            <Picker
              label="الفصل"
              value={data?.selectedClassroomId ?? ""}
              onChange={setClassroomId}
              options={(data?.classrooms ?? []).map((item) => ({
                value: item.id,
                label: `${item.nameAr} — ${item.stageNameAr}`,
              }))}
            />
            <Picker
              label="الفترة"
              value={period}
              onChange={(value) => setPeriod(value as PeriodKey)}
              options={PERIODS.map((value) => ({ value, label: PERIOD_OPTION_LABELS[value] }))}
            />
            <Picker
              label="العام الدراسي"
              value={academicYear}
              onChange={setAcademicYear}
              options={academicYearOptions(today).map((value) => ({ value, label: value }))}
            />
          </div>

          {children.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={createMutation.isPending}
                onClick={() => createMutation.mutate(data?.selectedClassroomId ?? null)}
              >
                {createMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <FilePlus2 className="size-4" />
                )}
                إنشاء لأطفال الفصل
              </Button>
              {(data?.classrooms.length ?? 0) > 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={createMutation.isPending}
                  onClick={() => createMutation.mutate(null)}
                >
                  <FilePlus2 className="size-4" />
                  إنشاء لجميع الفصول
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="outline" onClick={() => setCloneOpen(true)}>
                <Copy className="size-4" />
                استنساخ
              </Button>
              <span className="flex-1" />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={visibilityMutation.isPending}
                onClick={() => void changeBulkVisibility(true)}
              >
                <Eye className="size-4" />
                إظهار الكل لأولياء الأمور
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={visibilityMutation.isPending || visibleCount === 0}
                onClick={() => void changeBulkVisibility(false)}
              >
                <EyeOff className="size-4" />
                إخفاء الكل
              </Button>
            </div>
          ) : null}

          {isLoading ? (
            <div className="grid place-items-center p-14">
              <Loader2 className="size-6 animate-spin text-primary" />
            </div>
          ) : !data?.classrooms.length ? (
            <Message text="لا توجد فصول مسندة إليك حتى الآن — يرجى مراجعة إدارة المدرسة." />
          ) : !children.length ? (
            <Message text="لا يوجد أطفال مسجّلون في هذا الفصل حتى الآن." />
          ) : (
            <ul className="divide-y divide-border/60 rounded-3xl border border-border/60 bg-card">
              {children.map((item) => {
                const report = reportByChild.get(item.id);
                const filled = report ? filledCount(report.levels) : 0;
                const percent = Math.round((filled / ALL_CODES.length) * 100);
                return (
                  <li key={item.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setChildId(item.id)}
                      className="min-w-48 flex-1 text-right text-sm font-black text-foreground hover:text-primary hover:underline"
                    >
                      {item.nameAr}
                    </button>
                    <div className="w-40">
                      <p className="text-xs font-bold text-muted-foreground">
                        {report ? `${filled} من ${ALL_CODES.length}` : "لم يُنشأ بعد"}
                      </p>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                      </div>
                    </div>
                    <label className="flex w-32 items-center gap-2 text-xs font-bold text-muted-foreground">
                      <span dir="ltr" className="inline-flex">
                        <Switch
                          checked={report?.published ?? false}
                          disabled={
                            visibilityMutation.isPending || (!report?.published && filled === 0)
                          }
                          onCheckedChange={(visible) =>
                            visibilityMutation.mutate({ childIds: [item.id], visible })
                          }
                          aria-label={`ظهور تقرير ${item.nameAr} لولي الأمر`}
                        />
                      </span>
                      {report?.published ? "ظاهر" : "مخفي"}
                    </label>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" onClick={() => setChildId(item.id)}>
                        <Pencil className="size-4" />
                        تعبئة
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!report}
                        onClick={() => setPrintChildId(item.id)}
                      >
                        <Printer className="size-4" />
                        طباعة
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {cloneOpen ? (
        <CloneDialog
          period={period}
          academicYear={academicYear}
          sources={children.filter(
            (item) => filledCount(reportByChild.get(item.id)?.levels ?? {}) > 0,
          )}
          childIds={children.map((item) => item.id)}
          onClose={() => setCloneOpen(false)}
          onDone={refresh}
        />
      ) : null}

      {printed ? (
        <PeriodicReportPrint data={printed} onClose={() => setPrintChildId(null)} />
      ) : null}
    </div>
  );
}

function CloneDialog({
  period,
  academicYear,
  sources,
  childIds,
  onClose,
  onDone,
}: {
  period: PeriodKey;
  academicYear: string;
  /** Children whose report in this period already has levels to copy. */
  sources: { id: string; nameAr: string }[];
  childIds: string[];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const clone = useServerFn(periodicClone);
  const otherPeriods = PERIODS.filter((value) => value !== period);
  const [source, setSource] = useState<string>(FROM_PERIOD);
  const [sourcePeriod, setSourcePeriod] = useState<PeriodKey>(
    PERIODS[Math.max(PERIODS.indexOf(period) - 1, 0)] === period
      ? otherPeriods[0]!
      : PERIODS[PERIODS.indexOf(period) - 1]!,
  );
  const fromPeriod = source === FROM_PERIOD;

  const mutation = useMutation({
    mutationFn: () =>
      clone({
        data: {
          childIds: fromPeriod ? childIds : childIds.filter((id) => id !== source),
          academicYear,
          sourcePeriod: fromPeriod ? sourcePeriod : period,
          targetPeriod: period,
          sourceChildId: fromPeriod ? null : source,
        },
      }),
    onSuccess: async (result) => {
      if (result.cloned) toast.success(`تم الاستنساخ إلى ${result.cloned} تقرير.`);
      else toast.info("لا توجد تقارير يمكن الاستنساخ منها أو إليها.");
      await onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message || "تعذّر الاستنساخ."),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>استنساخ إلى {PERIOD_OPTION_LABELS[period]}</DialogTitle>
          <DialogDescription>
            يُنسخ التقييم إلى الخانات الفارغة فقط. ما عبّأته المعلمة لا يتغير، والتقارير الظاهرة
            لأولياء الأمور لا تتأثر.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Picker
            label="النسخ من"
            value={source}
            onChange={setSource}
            options={[
              { value: FROM_PERIOD, label: "تقرير كل طفل في فترة أخرى" },
              ...sources.map((item) => ({ value: item.id, label: `تقرير ${item.nameAr}` })),
            ]}
          />
          {fromPeriod ? (
            <Picker
              label="الفترة المنسوخة"
              value={sourcePeriod}
              onChange={(value) => setSourcePeriod(value as PeriodKey)}
              options={otherPeriods.map((value) => ({ value, label: PERIOD_OPTION_LABELS[value] }))}
            />
          ) : (
            <p className="text-xs font-bold text-muted-foreground">
              سيُنسخ تقييم هذا الطفل إلى بقية أطفال الفصل في الفترة نفسها.
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button type="button" disabled={mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}
            استنساخ لأطفال الفصل
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Picker({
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

function Message({ text }: { text: string }) {
  return (
    <p className="rounded-3xl border-2 border-dashed border-border/70 bg-card p-10 text-center text-sm font-black text-foreground">
      {text}
    </p>
  );
}
