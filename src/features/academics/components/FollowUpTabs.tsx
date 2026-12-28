/** The two follow-up systems, switched the same way wherever staff meet them. */
import { CalendarDays, FileBadge } from "lucide-react";
import type { ReactNode } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type FollowUpView = "weekly" | "periodic";

const TABS = [
  { value: "weekly", label: "المتابعة الأسبوعية والشهرية", icon: CalendarDays },
  { value: "periodic", label: "المتابعة النصف سنوي والسنوي", icon: FileBadge },
] as const;

/** `?view=periodic` in the address; weekly is the default and stays out of it. */
export function followUpSearch(search: Record<string, unknown>): { view?: "periodic" } {
  return search["view"] === "periodic" ? { view: "periodic" } : {};
}

export function FollowUpTabs({
  view,
  onChange,
  header,
  weekly,
  periodic,
}: {
  view: FollowUpView;
  onChange: (view: FollowUpView) => void;
  /** Shown under the switch in both views. */
  header?: ReactNode;
  weekly: ReactNode;
  periodic: ReactNode;
}) {
  return (
    <Tabs dir="rtl" value={view} onValueChange={(value) => onChange(value as FollowUpView)}>
      <TabsList className="grid h-auto w-full grid-cols-2 gap-1.5 rounded-3xl border border-border/60 bg-card p-1.5 print:hidden">
        {TABS.map(({ value, label, icon: Icon }) => (
          <TabsTrigger
            key={value}
            value={value}
            className="group flex-col gap-2 whitespace-normal rounded-2xl px-3 py-3 text-sm font-black hover:bg-muted data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md sm:flex-row sm:gap-3 sm:text-base"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition-colors group-data-[state=active]:bg-gold group-data-[state=active]:text-gold-foreground">
              <Icon className="size-5" />
            </span>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {header ? <div className="mt-4 print:hidden">{header}</div> : null}
      <TabsContent value="weekly" className="mt-5">
        {weekly}
      </TabsContent>
      <TabsContent value="periodic" className="mt-5">
        {periodic}
      </TabsContent>
    </Tabs>
  );
}
