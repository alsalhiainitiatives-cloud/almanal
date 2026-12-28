import { createFileRoute } from "@tanstack/react-router";

import { AcademicReports } from "@/features/academics/components/AcademicReports";
import { FollowUpTabs, followUpSearch } from "@/features/academics/components/FollowUpTabs";
import { PeriodicIssueBoard } from "@/features/academics/components/PeriodicIssueBoard";
import { canEditCurriculum } from "@/features/academics/academics";
import { AmsShell } from "@/features/ams/components/AmsShell";
import { useAuth } from "@/features/auth/AuthProvider";

export const Route = createFileRoute("/_authenticated/ams/academics/reports")({
  validateSearch: followUpSearch,
  head: () => ({
    meta: [
      { title: "التقارير الأكاديمية — التتبع الأكاديمي | مدارس وروضة المنال" },
      { name: "description", content: "تقارير تقدم الطفل والفصل قابلة للطباعة والمشاركة." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AcademicReportsPage,
});

function AcademicReportsPage() {
  const { roles, hasAnyPermission } = useAuth();
  const { view } = Route.useSearch();
  const navigate = Route.useNavigate();

  if (!canEditCurriculum(roles) && !hasAnyPermission(["academic_reports.view"])) {
    return (
      <AmsShell title="التقارير الأكاديمية">
        <div className="rounded-3xl border-2 border-dashed border-border/70 bg-card p-10 text-center">
          <p className="text-sm font-black text-foreground">
            هذا القسم متاح للمعلمات وإدارة المدرسة فقط.
          </p>
        </div>
      </AmsShell>
    );
  }

  return (
    <AmsShell title="التقارير الأكاديمية" description="معاينة التقارير وطباعتها وإظهارها لأولياء الأمور" wide>
      <FollowUpTabs
        view={view ?? "weekly"}
        onChange={(next) => navigate({ search: next === "periodic" ? { view: next } : {} })}
        weekly={<AcademicReports />}
        periodic={<PeriodicIssueBoard />}
      />
    </AmsShell>
  );
}
