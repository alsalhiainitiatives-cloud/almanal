/**
 * Full report document («تقرير رياض الأطفال»): cover, every section table and
 * the four period note blocks, laid out for A4 like the school's paper report.
 *
 * Rendered in a portal directly under <body> so printing can hide the rest of
 * the app and let the browser paginate the document normally.
 */
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { school } from "@/data/site";
import { useBrandLogoUrl } from "@/features/site-content/SiteContentProvider";
import { SCALE_LABELS, TRIANGLE_LABELS, type TriangleScale } from "../assessments";
import {
  PERIODS,
  PERIOD_LABELS,
  type PeriodicDocumentData,
  type PeriodicFields,
  type PeriodicLevels,
} from "../periodic";
import {
  PERIODIC_SECTIONS,
  type PeriodicItem,
  type PeriodicSection,
} from "../periodic-template";
import { EvaluationShapes, SHAPES, ShapeGlyph } from "./EvaluationShapes";

const PRINT_CSS = `
@media print {
  @page { size: A4 portrait; margin: 10mm; }
  html, body { height: auto !important; overflow: visible !important; }
  body > *:not(#periodic-report) { display: none !important; }
  #periodic-report { position: static !important; overflow: visible !important; padding: 0 !important; background: #fff !important; }
  #periodic-report * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

export function PeriodicReportPrint({
  data,
  onClose,
}: {
  data: PeriodicDocumentData;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div
      id="periodic-report"
      role="dialog"
      aria-modal="true"
      aria-label={`تقرير ${data.childName}`}
      dir="rtl"
      className="fixed inset-0 z-[80] overflow-auto bg-muted pb-10"
    >
      <style>{PRINT_CSS}</style>
      <div className="sticky top-0 start-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 print:hidden">
        <p className="min-w-0 truncate text-sm font-black text-foreground">
          {data.childName} — {PERIOD_LABELS[data.period]}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" />
            طباعة / حفظ PDF
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            <X className="size-4" />
            إغلاق
          </Button>
        </div>
      </div>

      <article className="mx-auto w-[190mm] text-foreground">
        <Cover data={data} />
        <div className="mt-6 bg-card p-6 print:mt-0 print:p-0">
          {PERIODIC_SECTIONS.map((section) => (
            <SectionTable key={section.key} section={section} levels={data.levels} />
          ))}
        </div>
        <NotesPages notes={data.notes} />
      </article>
    </div>,
    document.body,
  );
}

function Cover({ data }: { data: PeriodicDocumentData }) {
  const logoUrl = useBrandLogoUrl();
  const rows = [
    ["الاسم", data.childName, "Name", data.childNameEn ?? data.childName],
    ["الفصل", data.classroomName, "Class", data.classroomName],
    ["العام", data.academicYear, "Year", data.academicYear],
    ["الفترة", PERIOD_LABELS[data.period], "Period", PERIOD_EN[data.period]],
  ] as const;

  return (
    <section className="mt-6 flex min-h-[270mm] flex-col items-center border-2 border-primary bg-card p-10 text-center break-after-page print:mt-0">
      <p className="text-sm font-bold">بسم الله الرحمن الرحيم</p>
      {logoUrl ? (
        <img src={logoUrl} alt={school.name} className="mt-8 h-44 w-44 object-contain" />
      ) : null}
      <h1 className="mt-6 text-4xl font-black text-primary">تقرير رياض الأطفال</h1>
      <p className="mt-2 text-base font-bold text-muted-foreground">روضة المنال مونتيسوري</p>

      <table className="mt-10 w-full border-collapse text-sm">
        <tbody>
          {rows.map(([ar, arValue, en, enValue]) => (
            <tr key={ar}>
              <td className="w-1/2 border border-primary/40 px-4 py-3 text-right">
                <span className="font-bold text-muted-foreground">{ar}: </span>
                <bdi className="font-black" dir={ar === "العام" ? "ltr" : "auto"}>{arValue}</bdi>
              </td>
              <td dir="ltr" className="w-1/2 border border-primary/40 px-4 py-3 text-left">
                <span className="font-bold text-muted-foreground">{en}: </span>
                <bdi className="font-black">{enValue}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-8 grid w-full grid-cols-2 gap-6">
        {(["performance", "growth"] as TriangleScale[]).map((scale) => (
          <table key={scale} className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th
                  colSpan={2}
                  className="border border-primary/40 bg-primary px-3 py-2 font-black text-primary-foreground"
                >
                  رموز {SCALE_LABELS[scale]}
                </th>
              </tr>
            </thead>
            <tbody>
              {SHAPES.map((shape) => (
                <tr key={shape}>
                  <td className="border border-primary/40 px-3 py-2 font-bold">
                    {TRIANGLE_LABELS[scale][shape]}
                  </td>
                  <td className="w-20 border border-primary/40 px-3 py-2">
                    <ShapeGlyph shape={shape} className="mx-auto h-6 w-8 text-primary" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>

      <div className="mt-auto space-y-1 pt-8 text-sm font-bold text-muted-foreground">
        <p>* جميع الأنشطة تقدم باللغتين.</p>
        <p>* تفضلًا منكم، نرجو إعادة التقرير غدًا مع توقيع ولي الأمر.</p>
      </div>
    </section>
  );
}

const PERIOD_EN = {
  t1p1: "Term 1 / Period 1",
  t1p2: "Term 1 / Period 2",
  t2p1: "Term 2 / Period 1",
  t2p2: "Term 2 / Period 2",
} as const;

function SectionTable({ section, levels }: { section: PeriodicSection; levels: PeriodicLevels }) {
  const rowCount = Math.max(...section.columns.map((column) => column.length));
  const english = section.lang === "en";
  const activity = english ? "Activity" : "النشاط";
  const evaluation = english ? "Evaluation" : "التقييم";

  return (
    <section dir={english ? "ltr" : "rtl"} className="mb-6">
      <table className="w-full table-fixed border-collapse text-[11px] leading-snug">
        <colgroup>
          {section.columns.map((_, index) => [
            <col key={`a${index}`} />,
            <col key={`e${index}`} className="w-[92px]" />,
          ])}
        </colgroup>
        <thead>
          <tr>
            <th
              colSpan={section.columns.length * 2}
              className="border border-primary/40 bg-primary px-2 py-1.5 text-center text-sm font-black text-primary-foreground"
            >
              {section.title}
            </th>
          </tr>
          <tr className="bg-primary/10 text-primary">
            {section.columns.map((_, index) => [
              <th key={`a${index}`} className="border border-primary/40 px-1 py-1 font-black">
                {activity}
              </th>,
              <th key={`e${index}`} className="border border-primary/40 px-1 py-1 font-black">
                {evaluation}
              </th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rowCount }, (_, rowIndex) => (
            <tr key={rowIndex} className="break-inside-avoid">
              {section.columns.map((column, columnIndex) => {
                const entry = column[rowIndex];
                if (entry && "heading" in entry) {
                  return (
                    <td
                      key={columnIndex}
                      colSpan={2}
                      className="border border-primary/40 bg-gold/20 px-1 py-1 text-center font-black"
                    >
                      ({entry.heading})
                    </td>
                  );
                }
                return [
                  <td
                    key={`a${columnIndex}`}
                    className="border border-primary/40 px-1.5 py-1 text-center font-bold"
                  >
                    {entry?.label}
                    {entry?.note ? (
                      <span className="block text-[9px] font-semibold text-muted-foreground">
                        {entry.note}
                      </span>
                    ) : null}
                  </td>,
                  <td key={`e${columnIndex}`} className="border border-primary/40 p-1 text-center">
                    {entry ? <PrintedLevel item={entry} section={section} levels={levels} /> : null}
                  </td>,
                ];
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function PrintedLevel({
  item,
  section,
  levels,
}: {
  item: PeriodicItem;
  section: PeriodicSection;
  levels: PeriodicLevels;
}) {
  if (!item.bilingual) {
    return <EvaluationShapes size="print" scale={section.scale} level={levels[item.id] ?? 0} />;
  }
  return (
    <div className="space-y-0.5">
      {(["ar", "en"] as const).map((lang) => (
        <div key={lang} className="flex items-center justify-center gap-0.5">
          <span className="w-2 text-[9px] font-black">{lang === "ar" ? "ع" : "E"}</span>
          <EvaluationShapes
            size="print"
            scale={section.scale}
            level={levels[`${item.id}:${lang}`] ?? 0}
          />
        </div>
      ))}
    </div>
  );
}

function NotesPages({ notes }: { notes: PeriodicDocumentData["notes"] }) {
  return (
    <>
      {[PERIODS.slice(0, 2), PERIODS.slice(2)].map((pair) => (
        <section
          key={pair[0]}
          className="mt-6 min-h-[270mm] space-y-8 border-2 border-primary bg-card p-8 break-before-page print:mt-0"
        >
          {pair.map((period) => (
            <NotesBlock key={period} title={PERIOD_LABELS[period]} fields={notes[period]} />
          ))}
        </section>
      ))}
    </>
  );
}

function NotesBlock({ title, fields }: { title: string; fields: PeriodicFields | undefined }) {
  const date = fields?.reportDate ? new Date(`${fields.reportDate}T12:00:00`) : null;
  const hijri = date
    ? new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", { dateStyle: "short" }).format(date)
    : null;
  const gregorian = date ? new Intl.DateTimeFormat("en-GB").format(date) : null;

  return (
    <div className="space-y-4 text-sm break-inside-avoid">
      <h2 className="rounded-md bg-primary py-1.5 text-center font-black text-primary-foreground">
        {title}
      </h2>
      <Notes label="ملاحظات المعلمة" value={fields?.notesAr} />
      <div className="grid grid-cols-3 gap-4">
        <Line label="الاسم" value={fields?.teacherNameAr} />
        <Line label="التوقيع" />
        <Line label="التاريخ" value={hijri} />
      </div>
      <div dir="ltr" className="space-y-4">
        <Notes label="Teacher's comments" value={fields?.notesEn} />
        <div className="grid grid-cols-3 gap-4">
          <Line label="Name" value={fields?.teacherNameEn} />
          <Line label="Signature" />
          <Line label="Date" value={gregorian} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Line label="مديرة الروضة / المدرسة" value={fields?.principalName} />
        <Line label="التوقيع" />
      </div>
      <Notes label="ملاحظات ولي الأمر" />
      <div className="grid grid-cols-3 gap-4">
        <Line label="الاسم" />
        <Line label="التوقيع" />
        <Line label="التاريخ" />
      </div>
    </div>
  );
}

function Notes({ label, value }: { label: string; value?: string | null | undefined }) {
  return (
    <div>
      <p className="font-black text-primary">{label}:</p>
      {value ? (
        <p className="mt-1 whitespace-pre-wrap break-words font-semibold leading-relaxed">{value}</p>
      ) : (
        <>
          <div className="h-5 border-b border-dotted border-foreground/50" />
          <div className="h-6 border-b border-dotted border-foreground/50" />
        </>
      )}
    </div>
  );
}

function Line({ label, value }: { label: string; value?: string | null | undefined }) {
  return (
    <p className="flex items-end gap-1.5">
      <span className="shrink-0 font-bold">{label}:</span>
      <span className="min-h-5 min-w-0 flex-1 border-b border-dotted border-foreground/50 font-semibold">
        {value}
      </span>
    </p>
  );
}
