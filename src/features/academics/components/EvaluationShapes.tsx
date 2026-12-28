/**
 * The school's three fixed evaluation shapes — line, angle, full triangle —
 * each with its own check box, exactly as on the paper report.
 */
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  SCALE_LABELS,
  TRIANGLE_LABELS,
  type TriangleLevel,
  type TriangleScale,
} from "../assessments";

export const SHAPES = [1, 2, 3] as const;
export type Shape = (typeof SHAPES)[number];

/** "both": one choice records performance and growth together. */
export type ShapeScale = TriangleScale | "both";

export function shapeLabel(scale: ShapeScale, level: TriangleLevel): string {
  return scale === "both"
    ? `${TRIANGLE_LABELS.performance[level]} / ${TRIANGLE_LABELS.growth[level]}`
    : TRIANGLE_LABELS[scale][level];
}

/** Base, left side, right side — a shape draws the first `shape` of them. */
const LINES = [
  { x1: 5, y1: 33, x2: 43, y2: 33 },
  { x1: 5, y1: 33, x2: 24, y2: 4 },
  { x1: 24, y1: 4, x2: 43, y2: 33 },
];

export function ShapeGlyph({
  shape,
  colors,
  className,
}: {
  shape: Shape;
  colors?: string[] | undefined;
  className?: string | undefined;
}) {
  return (
    <svg viewBox="0 0 48 38" className={cn("h-4 w-5", className)} aria-hidden="true">
      {LINES.slice(0, shape).map((line, index) => (
        <line
          key={index}
          {...line}
          stroke={colors?.[index] ?? "currentColor"}
          strokeWidth={4}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

const SIZES = {
  sm: { box: "w-8 gap-0.5 py-1", glyph: "h-3.5 w-[18px]", check: "size-3", tick: "size-2.5" },
  md: { box: "w-12 gap-1 py-1.5", glyph: "h-6 w-[30px]", check: "size-4", tick: "size-3" },
  print: { box: "w-[26px] gap-px py-[3px]", glyph: "h-3 w-[15px]", check: "size-2.5", tick: "size-2" },
};

export function EvaluationShapes({
  scale,
  level,
  colors,
  size = "sm",
  label,
  onSelect,
}: {
  scale: ShapeScale;
  level: TriangleLevel;
  /** Month colours of the reached lines; omitted where months are not tracked. */
  colors?: string[] | undefined;
  size?: keyof typeof SIZES;
  /** What is being evaluated, for screen readers. */
  label?: string | undefined;
  /** Without it the shapes are read-only. */
  onSelect?: ((shape: Shape) => void) | undefined;
}) {
  const sizes = SIZES[size];
  const scaleName =
    scale === "both" ? `${SCALE_LABELS.performance} و${SCALE_LABELS.growth}` : SCALE_LABELS[scale];
  const prefix = label ? `${label} — ${scaleName}` : scaleName;

  return (
    <div
      role="group"
      aria-label={prefix}
      dir="ltr"
      className="inline-flex shrink-0 divide-x divide-border overflow-hidden rounded-md border border-border bg-background print:border-foreground/60"
    >
      {SHAPES.map((shape) => {
        const checked = level === shape;
        const content = (
          <>
            <ShapeGlyph shape={shape} colors={checked ? colors : undefined} className={sizes.glyph} />
            <span
              className={cn(
                "grid place-items-center rounded-[3px] border",
                sizes.check,
                checked
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-foreground/40 bg-background",
              )}
            >
              {checked ? <Check className={sizes.tick} strokeWidth={4} /> : null}
            </span>
          </>
        );
        const className = cn(
          "flex flex-col items-center",
          sizes.box,
          checked ? "bg-primary/10 text-primary" : "text-foreground/60",
        );
        if (!onSelect) {
          return (
            <span
              key={shape}
              role="img"
              aria-label={`${shapeLabel(scale, shape)}${checked ? " ✓" : ""}`}
              className={className}
            >
              {content}
            </span>
          );
        }
        return (
          <button
            key={shape}
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={`${prefix}: ${shapeLabel(scale, shape)}`}
            title={shapeLabel(scale, shape)}
            onClick={() => onSelect(shape)}
            className={cn(
              className,
              "cursor-pointer transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            )}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
