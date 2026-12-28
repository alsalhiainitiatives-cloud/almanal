/** Guardian view: the half-year / annual reports the school has made visible. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PERIOD_OPTION_LABELS, type PeriodicDocumentData } from "../periodic";
import { periodicParentReports } from "@/lib/periodic.functions";
import { PeriodicReportPrint } from "./PeriodicReportPrint";

export function ParentPeriodicReports() {
  const load = useServerFn(periodicParentReports);
  const [open, setOpen] = useState<PeriodicDocumentData | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["parent-periodic-reports"],
    queryFn: () => load(),
  });

  if (isLoading) {
    return (
      <div className="grid h-40 place-items-center">
        <Loader2 className="size-5 animate-spin text-primary" />
      </div>
    );
  }
  if (error || !data?.length) {
    return (
      <p className="rounded-3xl border border-border/60 bg-card p-10 text-center text-sm font-bold text-muted-foreground">
        {error
          ? "تعذّر تحميل التقارير. حدّث الصفحة وحاول مرة أخرى."
          : "لا توجد تقارير متاحة حاليًا. سيظهر التقرير هنا بعد أن تتيحه المدرسة."}
      </p>
    );
  }

  return (
    <>
      <ul className="divide-y divide-border/60 rounded-3xl border border-border/60 bg-card">
        {data.map((report) => (
          <li
            key={`${report.childName}-${report.academicYear}-${report.period}`}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-4"
          >
            <div>
              <h2 className="text-sm font-black text-foreground">{report.childName}</h2>
              <p className="text-xs font-bold text-muted-foreground">
                {PERIOD_OPTION_LABELS[report.period]} · {report.academicYear} · {report.classroomName}
              </p>
            </div>
            <Button type="button" size="sm" onClick={() => setOpen(report)}>
              <FileText className="size-4" />
              عرض التقرير
            </Button>
          </li>
        ))}
      </ul>
      {open ? <PeriodicReportPrint data={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
