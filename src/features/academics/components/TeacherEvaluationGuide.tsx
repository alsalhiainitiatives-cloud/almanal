/**
 * دليل التقييم للمعلمات — ثابت في رأس صفحة التقييمات ويشرح الأشكال الثلاثة
 * للأداء والنمو. (دليل أولياء الأمور منفصل في EvaluationGuide.tsx)
 */
import { BookOpen } from "lucide-react";

import { SCALE_LABELS, TRIANGLE_LABELS, type TriangleScale } from "../assessments";
import { SHAPES, ShapeGlyph } from "./EvaluationShapes";

const SCALES: TriangleScale[] = ["performance", "growth"];

export function TeacherEvaluationGuide() {
  return (
    <section
      aria-label="دليل التقييم"
      className="space-y-3 rounded-3xl border border-primary/25 bg-primary/5 p-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-black text-primary">
          <BookOpen className="size-4 self-center" />
          دليل التقييم
        </h2>
        <p className="text-xs font-bold text-muted-foreground">
          اضغطي على المربع تحت الشكل المناسب، واضغطي عليه مرة ثانية لإلغائه. الحفظ تلقائي.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {SCALES.map((scale) => (
          <div key={scale} className="flex flex-wrap items-center gap-2">
            <h3 className="w-24 shrink-0 text-xs font-black text-foreground">
              رموز {SCALE_LABELS[scale]}
            </h3>
            <ul className="flex flex-1 flex-wrap gap-2">
              {SHAPES.map((shape) => (
                <li
                  key={shape}
                  className="flex items-center gap-2 rounded-xl border border-border/60 bg-card px-3 py-2 text-xs font-bold text-foreground"
                >
                  <ShapeGlyph shape={shape} className="h-5 w-6 text-primary" />
                  {TRIANGLE_LABELS[scale][shape]}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
