import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TriangleLevel } from "@/features/academics/assessments";
import { PERIODS, type PeriodicFields } from "@/features/academics/periodic";
import type { TemplateSection } from "@/features/academics/periodic-sections";

const period = z.enum(PERIODS);
const academicYear = z.string().regex(/^\d{4}-\d{4}$/);
const childIds = z.array(z.string().uuid()).min(1).max(200);
const text = (max: number) => z.string().trim().max(max).nullable().optional();
const itemId = z.string().regex(/^[a-z0-9-]{1,60}$/);
const levelCode = /^[a-z0-9-]{1,60}(:ar|:en)?$/;

const templateSection = z
  .object({
    key: itemId,
    title: z.string().trim().min(1).max(160),
    lang: z.enum(["ar", "en"]),
    scale: z.enum(["performance", "growth"]),
    sortOrder: z.number().int().min(0).max(100000),
    hidden: z.boolean(),
    entries: z
      .array(
        z.union([
          z.object({ heading: z.string().trim().min(1).max(160) }).strict(),
          z
            .object({
              id: itemId,
              label: z.string().trim().min(1).max(200),
              note: z.string().trim().max(200).optional(),
              bilingual: z.boolean().optional(),
              hidden: z.boolean().optional(),
            })
            .strict(),
        ]),
      )
      .max(300),
  })
  .refine(
    ({ entries }) => {
      const ids = entries.flatMap((entry) => ("id" in entry ? [entry.id] : []));
      return new Set(ids).size === ids.length;
    },
    { message: "يوجد بند مكرر في القسم." },
  );

const saveSchema = z.object({
  childId: z.string().uuid(),
  academicYear,
  period,
  levels: z
    .record(z.string(), z.number().int().min(0).max(3))
    .refine((levels) => Object.keys(levels).every((code) => levelCode.test(code)), {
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

export const periodicTemplateSave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        classroomId: z.string().uuid(),
        academicYear,
        period,
        sections: z.array(templateSection).min(1).max(60),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { saveTemplateSections } = await import("@/features/academics/periodic.server");
    return saveTemplateSections(context.supabase, context.userId, {
      ...data,
      sections: data.sections as TemplateSection[],
    });
  });

export const periodicTemplateCopy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        classroomId: z.string().uuid(),
        targetIds: z.array(z.string().uuid()).min(1).max(100),
        academicYear,
        period,
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { copyTemplate } = await import("@/features/academics/periodic.server");
    return copyTemplate(context.supabase, context.userId, data);
  });

export const periodicCurriculum = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ classroomId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { getCurriculumLessons } = await import("@/features/academics/periodic.server");
    return getCurriculumLessons(context.supabase, data.classroomId);
  });
