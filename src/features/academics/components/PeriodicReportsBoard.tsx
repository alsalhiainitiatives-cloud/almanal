/**
 * Half-year / annual reports of one classroom: create, clone, fill,
 * and edit the activities they contain. Issuing them is PeriodicIssueBoard.
 */
import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Copy, FilePlus2, FileText, ListChecks, Loader2, Pencil, Printer } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PERIODS,
  PERIOD_OPTION_LABELS,
  mergePatch,
  type PeriodicBoard,
  type PeriodicPatch,
  type PeriodicReport,
  type PeriodKey,
} from "../periodic";
import { periodicClone, periodicCreate, periodicSave } from "@/lib/periodic.functions";
import { useAutoSaver } from "../use-auto-saver";
import type { Shape } from "./EvaluationShapes";
import {
  Message,
  PeriodicFilters,
  Picker,
  Progress,
  draftReport,
  usePeriodicBoard,
  usePeriodicVisibility,
} from "./PeriodicBoardState";
import { PeriodicReportEditor } from "./PeriodicReportEditor";
import { PeriodicReportPrint } from "./PeriodicReportPrint";
import { PeriodicTemplateEditor } from "./PeriodicTemplateEditor";

type Save = PeriodicPatch & { childId: string; academicYear: string; period: PeriodKey };

const mergeSave = (previous: Save, next: Save): Save => ({ ...next, ...mergePatch(previous, next) });

const FROM_PERIOD = "period";

export function PeriodicReportsBoard() {
  const board = usePeriodicBoard();
  const { academicYear, period, queryKey, data, children, room, selectedId } = board;
  const save = useServerFn(periodicSave);
  const create = useServerFn(periodicCreate);
  const queryClient = useQueryClient();

  const [childId, setChildId] = useState<string | null>(null);
  const [printChildId, setPrintChildId] = useState<string | null>(null);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [editingItems, setEditingItems] = useState(false);

  const { saver, status } = useAutoSaver<Save>((value) => save({ data: value }), mergeSave);

  const refresh = async () => {
    await saver.flush();
    await queryClient.invalidateQueries({ queryKey: ["periodic-board"] });
  };

  const edit = useCallback(
    (target: string, change: (report: PeriodicReport) => PeriodicPatch) => {
      const cached = queryClient.getQueryData<PeriodicBoard>(queryKey);
      if (!cached) return;
      const existing = cached.reports.find((report) => report.childId === target);
      const base = existing ?? draftReport(target, selectedId, period);
      const patch = change(base);
      const next: PeriodicReport = {
        ...base,
        ...patch.fields,
        levels: { ...base.levels, ...patch.levels },
      };
      queryClient.setQueryData<PeriodicBoard>(queryKey, {
        ...cached,
        reports: existing
          ? cached.reports.map((report) => (report === existing ? next : report))
          : [...cached.reports, next],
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
    [academicYear, period, queryClient, queryKey, saver, selectedId],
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

  const visibilityMutation = usePeriodicVisibility(board, () => saver.flush());

  if (board.error) {
    return (
      <Message
        text={board.error instanceof Error ? board.error.message : "تعذّر تحميل التقارير."}
      />
    );
  }

  const childIndex = children.findIndex((child) => child.id === childId);
  const child = children[childIndex];
  const previousChild = children[childIndex - 1];
  const nextChild = children[childIndex + 1];
  const printed = printChildId ? board.documentFor(printChildId) : null;
  const template = data?.templates[selectedId];

  if (editingItems && data && room && template) {
    return (
      <PeriodicTemplateEditor
        classroom={room}
        classrooms={data.classrooms}
        academicYear={academicYear}
        period={period}
        template={template}
        reports={data.reports}
        onSaved={refresh}
        onClose={() => setEditingItems(false)}
      />
    );
  }

  return (
    <div className="space-y-4">
      {child ? (
        <PeriodicReportEditor
          key={child.id}
          childName={child.nameAr}
          subtitle={`${room?.nameAr ?? ""} · ${PERIOD_OPTION_LABELS[period]} · ${academicYear}`}
          sections={board.layoutOf(child.id).sections}
          report={board.reportOf(child.id)}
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
          <PeriodicFilters board={board} />

          {template ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={createMutation.isPending || !children.length}
                onClick={() => createMutation.mutate(selectedId || null)}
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
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!children.length}
                onClick={() => setCloneOpen(true)}
              >
                <Copy className="size-4" />
                استنساخ
              </Button>
              <span className="flex-1" />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-primary/40 text-primary"
                onClick={() => void saver.flush().then((saved) => saved && setEditingItems(true))}
              >
                <ListChecks className="size-4" />
                تعديل بنود التقرير
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to="/ams/academics/reports" search={{ view: "periodic" }}>
                  <FileText className="size-4" />
                  إصدار التقارير وإظهارها
                </Link>
              </Button>
            </div>
          ) : null}

          {board.isLoading ? (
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
                const exists = board.hasReport(item.id);
                const { filled, total } = board.progressOf(item.id);
                return (
                  <li key={item.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setChildId(item.id)}
                      className="min-w-48 flex-1 text-right text-sm font-black text-foreground hover:text-primary hover:underline"
                    >
                      {item.nameAr}
                    </button>
                    <Progress filled={filled} total={total} exists={exists} />
                    <div className="flex gap-2">
                      <Button type="button" size="sm" onClick={() => setChildId(item.id)}>
                        <Pencil className="size-4" />
                        تعبئة
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!exists}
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
          sources={children.filter((item) => board.progressOf(item.id).filled > 0)}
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
