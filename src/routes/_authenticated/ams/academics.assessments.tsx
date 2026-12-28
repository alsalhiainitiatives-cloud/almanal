import { createFileRoute } from "@tanstack/react-router";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AssessmentsBoard } from "@/features/academics/components/AssessmentsBoard";
import { PeriodicReportsBoard } from "@/features/academics/components/PeriodicReportsBoard";
import { TeacherEvaluationGuide } from "@/features/academics/components/TeacherEvaluationGuide";
import { canEditCurriculum } from "@/features/academics/academics";
import { AmsShell } from "@/features/ams/components/AmsShell";
import { useAuth } from "@/features/auth/AuthProvider";

export const Route = createFileRoute("/_authenticated/ams/academics/assessments")({
  validateSearch: (search: Record<string, unknown>): { view?: "periodic" } =>
    search["view"] === "periodic" ? { view: "periodic" } : {},
  head: () => ({
    meta: [
      { title: "التقييمات — التتبع الأكاديمي | مدارس وروضة المنال" },
      { name: "description", content: "رصد إتقان الطفل لكل درس ومهارة داخل المنهج." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AssessmentsPage,
});

function AssessmentsPage() {
  const { roles, hasAnyPermission } = useAuth();
  const { view } = Route.useSearch();
  const navigate = Route.useNavigate();

  if (!canEditCurriculum(roles) && !hasAnyPermission(["assessments.view", "assessments.create", "assessments.update"])) {
    return (
      <AmsShell title="التقييمات">
        <div className="rounded-3xl border-2 border-dashed border-border/70 bg-card p-10 text-center">
          <p className="text-sm font-black text-foreground">
            هذا القسم متاح للمعلمات وإدارة المدرسة فقط.
          </p>
        </div>
      </AmsShell>
    );
  }

  return (
    <AmsShell
      title="التقييمات"
      description="المتابعة الأسبوعية والشهرية، والتقرير النصف سنوي والسنوي"
      wide
    >
      <div className="space-y-5">
        <TeacherEvaluationGuide />
        <Tabs
          dir="rtl"
          value={view ?? "weekly"}
          onValueChange={(value) =>
            navigate({ search: value === "periodic" ? { view: "periodic" } : {} })
          }
        >
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="weekly" className="font-bold">
              المتابعة الأسبوعية والشهرية
            </TabsTrigger>
            <TabsTrigger value="periodic" className="font-bold">
              المتابعة النصف سنوي والسنوي
            </TabsTrigger>
          </TabsList>
          <TabsContent value="weekly" className="mt-4">
            <AssessmentsBoard />
          </TabsContent>
          <TabsContent value="periodic" className="mt-4">
            <PeriodicReportsBoard />
          </TabsContent>
        </Tabs>
      </div>
    </AmsShell>
  );
}
