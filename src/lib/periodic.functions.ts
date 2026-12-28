import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TriangleLevel } from "@/features/academics/assessments";
import { ALL_CODES, PERIODS, type PeriodicFields } from "@/features/academics/periodic";

const period = z.enum(PERIODS);
const academicYear = z.string().regex(/^\d{4}-\d{4}$/);
const childIds = z.array(z.string().uuid()).min(1).max(200);
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const knownCodes = new Set(ALL_CODES);

const saveSchema = z.object({
  childId: z.string().uuid(),
  academicYear,
  period,
  levels: z
    .record(z.string(), z.number().int().min(0).max(3))
    .refine((levels) => Object.keys(levels).every((code) => knownCodes.has(code)), {
      message: "نشاط غير معروف في التقرير.",
    }),
  fields: z.object({
    notesAr: text(3000),
    notesEn: text(3000),
    teacherNameAr: text(160),
    teacherNameEn: text(160),
    principalName: text(160),
    reportDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
  }),
});

export const periodicBoard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ classroomId: z.string().uuid().nullable(), academicYear, period }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { getPeriodicBoard } = await import("@/features/academics/periodic.server");
    return getPeriodicBoard(context.supabase, context.userId, data);
  });

export const periodicSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => saveSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { savePeriodicPatch } = await import("@/features/academics/periodic.server");
    return savePeriodicPatch(context.supabase, {
      ...data,
      levels: data.levels as Record<string, TriangleLevel>,
      fields: data.fields as Partial<PeriodicFields>,
    });
  });

export const periodicCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ classroomId: z.string().uuid().nullable(), academicYear, period }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { createPeriodicReports } = await import("@/features/academics/periodic.server");
    return createPeriodicReports(context.supabase, context.userId, data);
  });

export const periodicClone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        childIds,
        academicYear,
        sourcePeriod: period,
        targetPeriod: period,
        sourceChildId: z.string().uuid().nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { clonePeriodicReports } = await import("@/features/academics/periodic.server");
    return clonePeriodicReports(context.supabase, data);
  });

export const periodicSetVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ childIds, academicYear, period, visible: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { setPeriodicVisibility } = await import("@/features/academics/periodic.server");
    return setPeriodicVisibility(context.supabase, context.userId, data);
  });

export const periodicParentReports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getParentPeriodicReports } = await import("@/features/academics/periodic.server");
    return getParentPeriodicReports(context.supabase, context.userId);
  });
