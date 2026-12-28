/** Entry screen of one child's periodic report — one section at a time. */
import { memo, useMemo, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { TriangleLevel, TriangleScale } from "../assessments";
import type { SaverStatus } from "../coalescing-saver";
import {
  filledCount,
  sectionCodes,
  type PeriodicFields,
  type PeriodicReport,
} from "../periodic";
import type { PeriodicItem, PeriodicSection } from "../periodic-template";
import { AutoSaveStatus } from "./AutoSaveStatus";
import { EvaluationShapes, type Shape } from "./EvaluationShapes";

const NOTES_TAB = "notes";
const NOTES = { key: NOTES_TAB, title: "الملاحظات والاعتماد", codes: [] as string[] };

export function PeriodicReportEditor({
  childName,
  subtitle,
  sections,
  report,
  status,
  onRetry,
  onSelect,
  onFields,
  onVisibility,
  visibilityPending,
  onPrint,
  onBack,
  onPrevious,
  onNext,
}: {
  childName: string;
  subtitle: string;
  /** The activities of the child's classroom. */
  sections: PeriodicSection[];
  report: PeriodicReport;
  status: SaverStatus;
  onRetry: () => void;
  onSelect: (code: string, shape: Shape) => void;
  onFields: (fields: Partial<PeriodicFields>) => void;
  onVisibility: (visible: boolean) => void;
  visibilityPending: boolean;
  onPrint: () => void;
  onBack: () => void;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
}) {
  const tabs = useMemo(
    () => [
      ...sections.map((item) => ({ key: item.key, title: item.title, codes: sectionCodes(item) })),
      NOTES,
    ],
    [sections],
  );
  const codes = useMemo(() => tabs.flatMap((item) => item.codes), [tabs]);
  const [tab, setTab] = useState(tabs[0]?.key ?? NOTES_TAB);
  const index = tabs.findIndex((item) => item.key === tab);
  const previousTab = tabs[index - 1];
  const nextTab = tabs[index + 1];
  const section = sections.find((item) => item.key === tab);
  const filled = filledCount(report.levels, codes);

  return (
    <div className="space-y-4">
      <div className="sticky top-2 z-30 space-y-3 rounded-3xl border border-border/60 bg-card p-4 shadow-soft">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={onBack}>
            <ArrowRight className="size-4" />
            قائمة الفصل
          </Button>
          <div className="min-w-40 flex-1">
            <h2 className="text-lg font-black text-foreground">{childName}</h2>
            <p className="text-xs font-bold text-muted-foreground">
              {subtitle} · {filled} من {codes.length}
            </p>
          </div>
          <AutoSaveStatus status={status} onRetry={onRetry} />
          <label className="flex items-center gap-2 text-xs font-bold text-foreground">
            <span dir="ltr" className="inline-flex">
              <Switch
                checked={report.published}
                disabled={visibilityPending || (!report.published && filled === 0)}
                onCheckedChange={onVisibility}
                aria-label="ظاهر لولي الأمر"
              />
            </span>
            ظاهر لولي الأمر
          </label>
          <Button type="button" variant="outline" size="sm" onClick={onPrint}>
            <Printer className="size-4" />
            معاينة وطباعة
          </Button>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!onPrevious}
              onClick={() => onPrevious?.()}
            >
              الطفل السابق
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!onNext}
              onClick={() => onNext?.()}
            >
              الطفل التالي
            </Button>
          </div>
        </div>
        <div role="tablist" aria-label="أقسام التقرير" className="flex gap-1.5 overflow-x-auto pb-1">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={item.key === tab}
              onClick={() => setTab(item.key)}
              className={cn(
                "shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition-colors",
                item.key === tab
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {item.title}
              {item.codes.length ? (
                <span className="ms-1.5 opacity-80" dir="ltr">
                  {filledCount(report.levels, item.codes)}/{item.codes.length}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {section ? (
        <section
          dir={section.lang === "en" ? "ltr" : "rtl"}
          className="space-y-3 rounded-3xl border border-border/60 bg-card p-4"
        >
          <h3 className="text-base font-black text-primary">{section.title}</h3>
          <div className="grid items-start gap-x-6 gap-y-3 lg:grid-cols-2 2xl:grid-cols-3">
            {section.columns.map((column, columnIndex) => (
              <ul key={columnIndex} className="divide-y divide-border/60 border-y border-border/60">
                {column.map((entry, entryIndex) =>
                  "heading" in entry ? (
                    <li
                      key={`heading-${entryIndex}`}
                      className="bg-gold/15 px-2 py-1.5 text-xs font-black text-foreground"
                    >
                      {entry.heading}
                    </li>
                  ) : (
                    <li key={entry.id}>
                      <ItemRow
                        item={entry}
                        scale={section.scale}
                        level={report.levels[entry.bilingual ? `${entry.id}:ar` : entry.id] ?? 0}
                        levelEn={entry.bilingual ? (report.levels[`${entry.id}:en`] ?? 0) : 0}
                        onSelect={onSelect}
                      />
                    </li>
                  ),
                )}
              </ul>
            ))}
          </div>
        </section>
      ) : (
        <NotesForm report={report} onFields={onFields} />
      )}

      <div className="flex justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!previousTab}
          onClick={() => previousTab && setTab(previousTab.key)}
        >
          <ChevronRight className="size-4" />
          {previousTab?.title ?? "البداية"}
        </Button>
        <Button
          type="button"
          disabled={!nextTab}
          onClick={() => nextTab && setTab(nextTab.key)}
        >
          {nextTab?.title ?? "النهاية"}
          <ChevronLeft className="size-4" />
        </Button>
      </div>
    </div>
  );
}

/** Memoized: a click repaints only its own row. */
const ItemRow = memo(function ItemRow({
  item,
  scale,
  level,
  levelEn,
  onSelect,
}: {
  item: PeriodicItem;
  scale: TriangleScale;
  level: TriangleLevel;
  levelEn: TriangleLevel;
  onSelect: (code: string, shape: Shape) => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-2 py-2">
      <p className="min-w-0 break-words text-sm font-bold text-foreground">
        {item.label}
        {item.note ? (
          <span className="block text-xs font-semibold text-muted-foreground">{item.note}</span>
        ) : null}
      </p>
      {item.bilingual ? (
        <div className="space-y-1">
          <BilingualRow mark="ع">
            <EvaluationShapes
              size="md"
              scale={scale}
              level={level}
              label={`${item.label} بالعربية`}
              onSelect={(shape) => onSelect(`${item.id}:ar`, shape)}
            />
          </BilingualRow>
          <BilingualRow mark="E">
            <EvaluationShapes
              size="md"
              scale={scale}
              level={levelEn}
              label={`${item.label} بالإنجليزية`}
              onSelect={(shape) => onSelect(`${item.id}:en`, shape)}
            />
          </BilingualRow>
        </div>
      ) : (
        <EvaluationShapes
          size="md"
          scale={scale}
          level={level}
          label={item.label}
          onSelect={(shape) => onSelect(item.id, shape)}
        />
      )}
    </div>
  );
});

function BilingualRow({ mark, children }: { mark: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-3 text-xs font-black text-muted-foreground">{mark}</span>
      {children}
    </div>
  );
}

function NotesForm({
  report,
  onFields,
}: {
  report: PeriodicReport;
  onFields: (fields: Partial<PeriodicFields>) => void;
}) {
  return (
    <section className="grid gap-4 rounded-3xl border border-border/60 bg-card p-4 md:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="periodic-notes-ar">ملاحظات المعلمة</Label>
        <Textarea
          id="periodic-notes-ar"
          rows={5}
          maxLength={3000}
          value={report.notesAr ?? ""}
          onChange={(event) => onFields({ notesAr: event.target.value })}
        />
      </div>
      <div dir="ltr" className="space-y-1.5">
        <Label htmlFor="periodic-notes-en">Teacher's comments</Label>
        <Textarea
          id="periodic-notes-en"
          rows={5}
          maxLength={3000}
          value={report.notesEn ?? ""}
          onChange={(event) => onFields({ notesEn: event.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="periodic-teacher-ar">اسم المعلمة</Label>
        <Input
          id="periodic-teacher-ar"
          maxLength={160}
          value={report.teacherNameAr ?? ""}
          onChange={(event) => onFields({ teacherNameAr: event.target.value })}
        />
      </div>
      <div dir="ltr" className="space-y-1.5">
        <Label htmlFor="periodic-teacher-en">Teacher's name</Label>
        <Input
          id="periodic-teacher-en"
          maxLength={160}
          value={report.teacherNameEn ?? ""}
          onChange={(event) => onFields({ teacherNameEn: event.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="periodic-principal">مديرة الروضة / المدرسة</Label>
        <Input
          id="periodic-principal"
          maxLength={160}
          value={report.principalName ?? ""}
          onChange={(event) => onFields({ principalName: event.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="periodic-date">تاريخ التقرير</Label>
        <Input
          id="periodic-date"
          type="date"
          value={report.reportDate ?? ""}
          onChange={(event) => onFields({ reportDate: event.target.value || null })}
        />
      </div>
      <p className="text-xs font-bold text-muted-foreground md:col-span-2">
        خانات التوقيع وملاحظات ولي الأمر تظهر فارغة في النسخة المطبوعة لتُعبأ بخط اليد.
      </p>
    </section>
  );
}
