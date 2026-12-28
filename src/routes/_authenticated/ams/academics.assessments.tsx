import { createFileRoute } from "@tanstack/react-router";

import { AssessmentsBoard } from "@/features/academics/components/AssessmentsBoard";
import { FollowUpTabs, followUpSearch } from "@/features/academics/components/FollowUpTabs";
import { PeriodicReportsBoard } from "@/features/academics/components/PeriodicReportsBoard";
import { TeacherEvaluationGuide } from "@/features/academics/components/TeacherEvaluationGuide";
import { canEditCurriculum } from "@/features/academics/academics";
import { AmsShell } from "@/features/ams/components/AmsShell";
import { useAuth } from "@/features/auth/AuthProvider";

export const Route = createFileRoute("/_authenticated/ams/academics/assessments")({
  validateSearch: followUpSearch,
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
    <AmsShell title="التقييمات" wide>
      <FollowUpTabs
        view={view ?? "weekly"}
        onChange={(next) => navigate({ search: next === "periodic" ? { view: next } : {} })}
        header={<TeacherEvaluationGuide />}
        weekly={<AssessmentsBoard />}
        periodic={<PeriodicReportsBoard />}
      />
    </AmsShell>
  );
}
