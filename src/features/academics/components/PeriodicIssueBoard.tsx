/** Issues the half-year / annual reports: preview, print and visibility to guardians. */
import { useState } from "react";
import { Eye, EyeOff, Loader2, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Switch } from "@/components/ui/switch";
import {
  Message,
  PeriodicFilters,
  Progress,
  usePeriodicBoard,
  usePeriodicVisibility,
} from "./PeriodicBoardState";
import { PeriodicReportPrint } from "./PeriodicReportPrint";

export function PeriodicIssueBoard() {
  const board = usePeriodicBoard();
  const visibility = usePeriodicVisibility(board);
  const confirm = useConfirm();
  const [printChildId, setPrintChildId] = useState<string | null>(null);

  if (board.error) {
    return (
      <Message
        text={board.error instanceof Error ? board.error.message : "تعذّر تحميل التقارير."}
      />
    );
  }

  const { children, data } = board;
  const visibleCount = children.filter((item) => board.reportOf(item.id).published).length;
  const printed = printChildId ? board.documentFor(printChildId) : null;

  const changeAll = async (visible: boolean) => {
    const ok = await confirm({
      title: visible ? "إظهار تقارير الفصل لأولياء الأمور؟" : "إخفاء تقارير الفصل عن أولياء الأمور؟",
      description: visible
        ? "سيرى كل ولي أمر تقرير طفله فقط. التقارير الفارغة تبقى مخفية."
        : "لن يتمكن أولياء الأمور من فتح تقارير هذه الفترة حتى تظهريها مرة أخرى.",
      confirmLabel: visible ? "إظهار" : "إخفاء",
    });
    if (ok) visibility.mutate({ childIds: children.map((item) => item.id), visible });
  };

  return (
    <div className="space-y-4">
      <PeriodicFilters board={board} />

      {board.isLoading ? (
        <div className="grid place-items-center p-14">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : !data?.classrooms.length ? (
        <Message text="لا توجد فصول مسندة إليك حتى الآن — يرجى مراجعة إدارة المدرسة." />
      ) : !children.length ? (
        <Message text="لا يوجد أطفال مسجّلون في هذا الفصل حتى الآن." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm font-black text-foreground">
              {visibleCount} من {children.length} ظاهر لأولياء الأمور
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={visibility.isPending}
              onClick={() => void changeAll(true)}
            >
              <Eye className="size-4" />
              إظهار الكل لأولياء الأمور
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={visibility.isPending || visibleCount === 0}
              onClick={() => void changeAll(false)}
            >
              <EyeOff className="size-4" />
              إخفاء الكل
            </Button>
          </div>

          <ul className="divide-y divide-border/60 rounded-3xl border border-border/60 bg-card">
            {children.map((item) => {
              const { published } = board.reportOf(item.id);
              const exists = board.hasReport(item.id);
              const { filled, total } = board.progressOf(item.id);
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
                  <p className="min-w-48 flex-1 text-sm font-black text-foreground">{item.nameAr}</p>
                  <Progress filled={filled} total={total} exists={exists} />
                  <label className="flex w-32 items-center gap-2 text-xs font-bold text-muted-foreground">
                    <span dir="ltr" className="inline-flex">
                      <Switch
                        checked={published}
                        disabled={visibility.isPending || (!published && filled === 0)}
                        onCheckedChange={(visible) =>
                          visibility.mutate({ childIds: [item.id], visible })
                        }
                        aria-label={`ظهور تقرير ${item.nameAr} لولي الأمر`}
                      />
                    </span>
                    {published ? "ظاهر" : "مخفي"}
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!exists}
                    onClick={() => setPrintChildId(item.id)}
                  >
                    <Printer className="size-4" />
                    معاينة وطباعة
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {printed ? (
        <PeriodicReportPrint data={printed} onClose={() => setPrintChildId(null)} />
      ) : null}
    </div>
  );
}
