/**
 * دليل التقييم للمعلمات — ثابت في رأس صفحة التقييمات: كل شكل ومعناه في الأداء
 * والنمو. (دليل أولياء الأمور منفصل في EvaluationGuide.tsx)
 */
import { BookOpen } from "lucide-react";

import { SCALE_LABELS, TRIANGLE_LABELS } from "../assessments";
import { SHAPES, ShapeGlyph } from "./EvaluationShapes";

export function TeacherEvaluationGuide() {
  return (
    <section
      aria-label="دليل التقييم"
      className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-3xl border border-primary/25 bg-primary/5 px-4 py-3"
    >
      <h2 className="flex items-center gap-2 text-sm font-black text-primary">
        <BookOpen className="size-4" />
        دليل التقييم
      </h2>
      <ul className="grid flex-1 gap-2 sm:grid-cols-3">
        {SHAPES.map((shape) => (
          <li
            key={shape}
            className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card px-4 py-2"
          >
            <ShapeGlyph shape={shape} className="h-7 w-9 shrink-0 text-primary" />
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 text-xs font-bold">
              <dt className="text-muted-foreground">{SCALE_LABELS.performance}</dt>
              <dd className="text-foreground">{TRIANGLE_LABELS.performance[shape]}</dd>
              <dt className="text-muted-foreground">{SCALE_LABELS.growth}</dt>
              <dd className="text-foreground">{TRIANGLE_LABELS.growth[shape]}</dd>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
