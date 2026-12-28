/**
 * «بنود التقرير»: the teacher's editor for what her classroom's half-year /
 * annual report contains — sections, activities and sub-headings.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  periodicCurriculum,
  periodicTemplateCopy,
  periodicTemplateSave,
} from "@/lib/periodic.functions";
import { cn } from "@/lib/utils";
import type { TriangleScale } from "../assessments";
import { PERIOD_LABELS, type PeriodicReport, type PeriodKey } from "../periodic";
import {
  DEFAULT_TEMPLATE,
  insertEntries,
  isCustomId,
  itemsFromLines,
  newCustomId,
  normalizeSection,
  sameSection,
  type TemplateEntry,
  type TemplateSection,
} from "../periodic-sections";
import { Picker } from "./PeriodicBoardState";

type Room = { id: string; nameAr: string; stageNameAr: string };

const END = "end";
const MAX_ENTRIES = 300;

/** Removed sections stay stored (hidden and empty) so older periods keep theirs. */
const isRemoved = (section: TemplateSection) => section.hidden && section.entries.length === 0;

const visibleCount = (section: TemplateSection) =>
  section.entries.filter((entry) => !("heading" in entry) && !entry.hidden).length;

export function PeriodicTemplateEditor({
  classroom,
  classrooms,
  academicYear,
  period,
  template,
  reports,
  onSaved,
  onClose,
}: {
  classroom: Room;
  classrooms: Room[];
  academicYear: string;
  period: PeriodKey;
  template: TemplateSection[];
  /** Reports of the period, to say which activities already carry an evaluation. */
  reports: PeriodicReport[];
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const save = useServerFn(periodicTemplateSave);
  const confirm = useConfirm();
  const [draft, setDraft] = useState<TemplateSection[] | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [addingSection, setAddingSection] = useState(false);
  const [copying, setCopying] = useState(false);

  const sections = draft ?? template;
  const listed = sections.filter((section) => !isRemoved(section));
  const active = listed.find((section) => section.key === activeKey) ?? listed[0];
  const changed = sections.filter(
    (section) =>
      !sameSection(
        template.find((item) => item.key === section.key),
        section,
      ),
  );
  const dirty = changed.length > 0;

  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const report of reports) {
      const ids = new Set(Object.keys(report.levels).map((code) => code.split(":")[0] ?? code));
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [reports]);

  const update = (key: string, change: Partial<TemplateSection>) =>
    setDraft(sections.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const saving = useMutation({
    mutationFn: async () => {
      const ready = changed.map(normalizeSection);
      for (const section of ready) {
        const blank = section.entries.some((entry) =>
          "heading" in entry ? !entry.heading : !entry.label,
        );
        if (!section.title) throw new Error("اكتبي اسم القسم قبل الحفظ.");
        if (blank) throw new Error(`يوجد بند بلا اسم في قسم «${section.title}».`);
        if (section.entries.length > MAX_ENTRIES) {
          throw new Error(`قسم «${section.title}» يتجاوز ${MAX_ENTRIES} بند.`);
        }
      }
      await save({ data: { classroomId: classroom.id, academicYear, period, sections: ready } });
      await onSaved();
    },
    onSuccess: () => {
      setDraft(null);
      toast.success(`تم حفظ بنود تقرير ${classroom.nameAr}.`);
    },
    onError: (e: Error) => toast.error(e.message || "تعذّر حفظ بنود التقرير."),
  });

  const confirmLeave = () =>
    confirm({
      title: "الخروج دون حفظ؟",
      description: "التعديلات التي لم تُحفظ على بنود التقرير ستضيع.",
      confirmLabel: "خروج دون حفظ",
      cancelLabel: "متابعة التعديل",
      tone: "danger",
    });

  useBlocker({
    shouldBlockFn: async () => dirty && !(await confirmLeave()),
    enableBeforeUnload: () => dirty,
  });

  const close = async () => {
    if (!dirty || (await confirmLeave())) onClose();
  };

  return (
    <div className="space-y-4">
      <div className="sticky top-2 z-30 flex flex-wrap items-center gap-3 rounded-3xl border border-border/60 bg-card p-4 shadow-soft">
        <Button type="button" variant="outline" size="sm" onClick={() => void close()}>
          <ArrowRight className="size-4" />
          قائمة الفصل
        </Button>
        <div className="min-w-48 flex-1">
          <h2 className="text-lg font-black text-foreground">بنود تقرير {classroom.nameAr}</h2>
          <p className="text-xs font-bold text-muted-foreground">
            {PERIOD_LABELS[period]} وما بعدها · {academicYear}
          </p>
        </div>
        {classrooms.length > 1 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={dirty || saving.isPending}
            title={dirty ? "احفظي التعديلات أولًا" : undefined}
            onClick={() => setCopying(true)}
          >
            <Copy className="size-4" />
            نسخ إلى فصول أخرى
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          disabled={!dirty || saving.isPending}
          onClick={() => saving.mutate()}
        >
          {saving.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {dirty ? "حفظ التعديلات" : "لا توجد تعديلات"}
        </Button>
      </div>

      <fieldset
        disabled={saving.isPending}
        className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]"
      >
        <nav
          aria-label="أقسام التقرير"
          className="flex gap-1.5 overflow-x-auto rounded-3xl border border-border/60 bg-card p-2 lg:flex-col"
        >
          {listed.map((section) => (
            <button
              key={section.key}
              type="button"
              aria-current={section.key === active?.key}
              onClick={() => setActiveKey(section.key)}
              className={cn(
                "flex shrink-0 items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-right text-xs font-bold transition-colors",
                section.key === active?.key
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground hover:bg-muted",
                section.hidden && section.key !== active?.key && "text-muted-foreground",
              )}
            >
              <span className={cn("lg:min-w-0", section.hidden && "line-through")}>
                {section.title}
              </span>
              <span className="shrink-0 opacity-80">
                {section.hidden ? <EyeOff className="size-3.5" /> : visibleCount(section)}
              </span>
            </button>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={() => setAddingSection(true)}
          >
            <Plus className="size-4" />
            إضافة قسم
          </Button>
        </nav>

        {active ? (
          <SectionEditor
            key={active.key}
            classroomId={classroom.id}
            section={active}
            usage={usage}
            onChange={(change) => update(active.key, change)}
            onRemove={async () => {
              const used = active.entries.some(
                (entry) => "id" in entry && (usage.get(entry.id) ?? 0) > 0,
              );
              const ok = await confirm({
                title: `حذف قسم «${active.title}»؟`,
                description: used
                  ? "في هذا القسم بنود قُيّم فيها أطفال، ولن تظهر تقييماتها في التقرير."
                  : "سيُحذف القسم وكل بنوده من تقرير هذا الفصل بعد الحفظ.",
                confirmLabel: "حذف القسم",
                tone: "danger",
              });
              if (ok) update(active.key, { hidden: true, entries: [] });
            }}
          />
        ) : null}
      </fieldset>

      {addingSection ? (
        <AddSectionDialog
          onClose={() => setAddingSection(false)}
          onAdd={(input) => {
            const key = newCustomId();
            const last = Math.max(0, ...sections.map((section) => section.sortOrder));
            setDraft([
              ...sections,
              { key, ...input, sortOrder: last + 10, hidden: false, entries: [] },
            ]);
            setActiveKey(key);
            setAddingSection(false);
          }}
        />
      ) : null}

      {copying ? (
        <CopyDialog
          classroom={classroom}
          targets={classrooms.filter((room) => room.id !== classroom.id)}
          academicYear={academicYear}
          period={period}
          onClose={() => setCopying(false)}
          onDone={onSaved}
        />
      ) : null}
    </div>
  );
}

function SectionEditor({
  classroomId,
  section,
  usage,
  onChange,
  onRemove,
}: {
  classroomId: string;
  section: TemplateSection;
  usage: Map<string, number>;
  onChange: (change: Partial<TemplateSection>) => void;
  onRemove: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const original = DEFAULT_TEMPLATE.find((item) => item.key === section.key);
  const { entries } = section;

  const setEntry = (index: number, entry: TemplateEntry) =>
    onChange({ entries: entries.map((item, at) => (at === index ? entry : item)) });

  const move = (index: number, step: -1 | 1) => {
    const next = [...entries];
    const [entry] = next.splice(index, 1);
    if (!entry) return;
    next.splice(index + step, 0, entry);
    onChange({ entries: next });
  };

  const remove = async (index: number) => {
    const entry = entries[index];
    const used = entry && "id" in entry ? (usage.get(entry.id) ?? 0) : 0;
    if (used) {
      const ok = await confirm({
        title: "حذف بند مُقيّم؟",
        description: `قُيّم هذا البند لعدد ${used} من الأطفال، ولن يظهر تقييمه في التقرير. يمكنك إخفاؤه بدل حذفه.`,
        confirmLabel: "حذف",
        tone: "danger",
      });
      if (!ok) return;
    }
    onChange({ entries: entries.filter((_, at) => at !== index) });
  };

  const restore = async () => {
    if (!original) return;
    const ok = await confirm({
      title: `استعادة بنود «${original.title}» الأصلية؟`,
      description: "ترجع بنود التقرير المعتمد، وتُحذف البنود التي أضفتها في هذا القسم.",
      confirmLabel: "استعادة",
    });
    if (ok) onChange(original);
  };

  return (
    <section className="space-y-4 rounded-3xl border border-border/60 bg-card p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1 space-y-1.5">
          <Label htmlFor="template-section-title">اسم القسم</Label>
          <Input
            id="template-section-title"
            dir="auto"
            maxLength={160}
            value={section.title}
            onChange={(event) => onChange({ title: event.target.value })}
            className="font-black"
          />
        </div>
        <label className="flex h-10 items-center gap-2 text-xs font-bold text-foreground">
          <span dir="ltr" className="inline-flex">
            <Switch
              checked={!section.hidden}
              onCheckedChange={(shown) => onChange({ hidden: !shown })}
              aria-label="إظهار القسم في التقرير"
            />
          </span>
          {section.hidden ? "القسم مخفي" : "القسم ظاهر"}
        </label>
        {original ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sameSection(original, section)}
            onClick={() => void restore()}
          >
            <RotateCcw className="size-4" />
            البنود الأصلية
          </Button>
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={() => void onRemove()}>
            <Trash2 className="size-4 text-destructive" />
            حذف القسم
          </Button>
        )}
      </div>

      <AddEntries
        classroomId={classroomId}
        entries={entries}
        onAdd={(added, headingIndex) =>
          onChange({ entries: insertEntries(entries, added, headingIndex) })
        }
      />

      {entries.length ? (
        <ol className="divide-y divide-border/60 rounded-2xl border border-border/60">
          {entries.map((entry, index) => {
            const heading = "heading" in entry;
            const used = heading ? 0 : (usage.get(entry.id) ?? 0);
            const name = heading ? entry.heading : entry.label;
            return (
              <li
                key={heading ? `heading-${index}` : entry.id}
                className={cn(
                  "flex flex-wrap items-center gap-2 px-3 py-2",
                  heading && "bg-gold/15",
                  !heading && entry.hidden && "bg-muted/60",
                )}
              >
                <Input
                  dir="auto"
                  maxLength={heading ? 160 : 200}
                  value={name}
                  aria-label={heading ? "عنوان فرعي" : "اسم البند"}
                  onChange={(event) =>
                    setEntry(
                      index,
                      heading
                        ? { heading: event.target.value }
                        : { ...entry, label: event.target.value },
                    )
                  }
                  className={cn(
                    "h-9 min-w-40 flex-[2] text-sm font-bold",
                    heading && "font-black",
                    !heading && entry.hidden && "text-muted-foreground line-through",
                  )}
                />
                {heading ? null : (
                  <Input
                    dir="auto"
                    maxLength={200}
                    value={entry.note ?? ""}
                    placeholder="توضيح (اختياري)"
                    aria-label={`توضيح ${name}`}
                    onChange={(event) => setEntry(index, { ...entry, note: event.target.value })}
                    className="h-9 min-w-32 flex-1 text-xs"
                  />
                )}
                <span className="w-24 text-xs font-bold text-muted-foreground">
                  {heading ? "عنوان فرعي" : used ? `قُيّم لـ ${used}` : entry.bilingual ? "ع / E" : ""}
                </span>
                <div className="flex gap-0.5">
                  <IconButton
                    label={`نقل ${name} للأعلى`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton
                    label={`نقل ${name} للأسفل`}
                    disabled={index === entries.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="size-4" />
                  </IconButton>
                  {heading ? null : (
                    <IconButton
                      label={entry.hidden ? `إظهار ${name}` : `إخفاء ${name}`}
                      onClick={() => setEntry(index, { ...entry, hidden: !entry.hidden })}
                    >
                      {entry.hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </IconButton>
                  )}
                  {heading || isCustomId(entry.id) ? (
                    <IconButton label={`حذف ${name}`} onClick={() => void remove(index)}>
                      <Trash2 className="size-4 text-destructive" />
                    </IconButton>
                  ) : (
                    <span className="size-8" />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="rounded-2xl border-2 border-dashed border-border/70 p-8 text-center text-sm font-bold text-muted-foreground">
          لا توجد بنود في هذا القسم. أضيفي أول بند من الأعلى.
        </p>
      )}
      <p className="text-xs font-bold text-muted-foreground">
        تعديل الاسم لتصحيح البند نفسه. لاستبداله بدرس آخر: أخفي البند القديم وأضيفي بندًا جديدًا.
      </p>
    </section>
  );
}

function AddEntries({
  classroomId,
  entries,
  onAdd,
}: {
  classroomId: string;
  entries: TemplateEntry[];
  onAdd: (added: TemplateEntry[], headingIndex: number | null) => void;
}) {
  const loadCurriculum = useServerFn(periodicCurriculum);
  const [text, setText] = useState("");
  const [bilingual, setBilingual] = useState(false);
  const [place, setPlace] = useState(END);
  const { data: units } = useQuery({
    queryKey: ["periodic-curriculum", classroomId],
    queryFn: () => loadCurriculum({ data: { classroomId } }),
    staleTime: 5 * 60_000,
  });

  const headings = entries.flatMap((entry, index) =>
    "heading" in entry ? [{ value: String(index), label: `تحت «${entry.heading}»` }] : [],
  );
  const target = headings.some((item) => item.value === place) ? Number(place) : null;
  const lines = itemsFromLines(text, bilingual);

  const add = (added: TemplateEntry[]) => {
    if (entries.length + added.length > MAX_ENTRIES) {
      toast.error(`الحد الأعلى للقسم ${MAX_ENTRIES} بند.`);
      return;
    }
    onAdd(added, target);
    setText("");
  };

  return (
    <div className="space-y-3 rounded-2xl bg-muted/50 p-3">
      <div className="space-y-1.5">
        <Label htmlFor="template-new-items">إضافة بنود — كل بند في سطر</Label>
        <Textarea
          id="template-new-items"
          dir="auto"
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {units?.length ? (
          <Picker
            label="أو من منهج الفصل"
            value=""
            onChange={(id) => {
              const lessons = units.find((unit) => unit.id === id)?.lessons ?? [];
              setText((current) => [current.trim(), ...lessons].filter(Boolean).join("\n"));
            }}
            options={units.map((unit) => ({
              value: unit.id,
              label: `${unit.label} (${unit.lessons.length})`,
            }))}
          />
        ) : null}
        {headings.length ? (
          <Picker
            label="المكان"
            value={target === null ? END : place}
            onChange={setPlace}
            options={[{ value: END, label: "نهاية القسم" }, ...headings]}
          />
        ) : null}
        <label className="flex h-10 items-center gap-2 text-xs font-bold text-foreground">
          <Checkbox
            checked={bilingual}
            onCheckedChange={(checked) => setBilingual(checked === true)}
          />
          تقييم بالعربية والإنجليزية
        </label>
        <span className="flex-1" />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={lines.length !== 1}
          onClick={() => add([{ heading: text.trim().slice(0, 160) }])}
        >
          <Plus className="size-4" />
          إضافة كعنوان فرعي
        </Button>
        <Button type="button" size="sm" disabled={!lines.length} onClick={() => add(lines)}>
          <Plus className="size-4" />
          {lines.length > 1 ? `إضافة البنود (${lines.length})` : "إضافة البند"}
        </Button>
      </div>
    </div>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="size-8"
      aria-label={label}
      title={label}
      disabled={disabled ?? false}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function AddSectionDialog({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (section: Pick<TemplateSection, "title" | "lang" | "scale">) => void;
}) {
  const [title, setTitle] = useState("");
  const [lang, setLang] = useState<"ar" | "en">("ar");
  const [scale, setScale] = useState<TriangleScale>("performance");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>إضافة قسم جديد</DialogTitle>
          <DialogDescription>يظهر القسم في آخر تقرير هذا الفصل بعد إضافة بنوده.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="new-section-title">اسم القسم</Label>
            <Input
              id="new-section-title"
              dir="auto"
              maxLength={160}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <Picker
            label="لغة القسم"
            value={lang}
            onChange={(value) => setLang(value === "en" ? "en" : "ar")}
            options={[
              { value: "ar", label: "العربية" },
              { value: "en", label: "الإنجليزية" },
            ]}
          />
          <Picker
            label="معنى الرموز"
            value={scale}
            onChange={(value) => setScale(value === "growth" ? "growth" : "performance")}
            options={[
              { value: "performance", label: "الأداء: أخذ الدرس، يتدرّب، أتقن" },
              { value: "growth", label: "النمو: يحتاج تذكير، أحيانًا، قادر دائمًا" },
            ]}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            type="button"
            disabled={!title.trim()}
            onClick={() => onAdd({ title: title.trim(), lang, scale })}
          >
            إضافة القسم
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CopyDialog({
  classroom,
  targets,
  academicYear,
  period,
  onClose,
  onDone,
}: {
  classroom: Room;
  targets: Room[];
  academicYear: string;
  period: PeriodKey;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const copy = useServerFn(periodicTemplateCopy);
  // Classrooms of one stage share a curriculum, so they start selected.
  const [selected, setSelected] = useState<string[]>(() =>
    targets.filter((room) => room.stageNameAr === classroom.stageNameAr).map((room) => room.id),
  );

  const mutation = useMutation({
    mutationFn: () =>
      copy({ data: { classroomId: classroom.id, targetIds: selected, academicYear, period } }),
    onSuccess: async (result) => {
      toast.success(`تم نسخ البنود إلى ${result.copied} فصل.`);
      await onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message || "تعذّر نسخ البنود."),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="max-w-lg">
        <DialogHeader>
          <DialogTitle>نسخ بنود {classroom.nameAr}</DialogTitle>
          <DialogDescription>
            تحل هذه البنود محل بنود الفصول المختارة في {PERIOD_LABELS[period]}. تقييمات الأطفال
            المحفوظة لا تُحذف.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 space-y-1 overflow-auto">
          {targets.map((room) => (
            <li key={room.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold text-foreground hover:bg-muted">
                <Checkbox
                  checked={selected.includes(room.id)}
                  onCheckedChange={(checked) =>
                    setSelected((current) =>
                      checked === true
                        ? [...current, room.id]
                        : current.filter((id) => id !== room.id),
                    )
                  }
                />
                {room.nameAr} — {room.stageNameAr}
              </label>
            </li>
          ))}
        </ul>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            إلغاء
          </Button>
          <Button
            type="button"
            disabled={!selected.length || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}
            نسخ البنود
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
