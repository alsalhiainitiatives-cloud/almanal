/**
 * The activities of the half-year / annual report, as each classroom edits them.
 *
 * A stored section replaces the school's default section from the period it was
 * saved in onwards; earlier periods keep what they were filled with. Sections a
 * classroom never touched come from `periodic-template.ts`.
 */
import type { TriangleScale } from "./assessments";
import type { PeriodKey } from "./periodic";
import {
  PERIODIC_SECTIONS,
  type PeriodicEntry,
  type PeriodicItem,
  type PeriodicSection,
} from "./periodic-template";

export type TemplateItem = PeriodicItem & { hidden?: boolean };
export type TemplateEntry = TemplateItem | { heading: string };
export type TemplateSection = {
  key: string;
  title: string;
  lang: "ar" | "en";
  scale: TriangleScale;
  sortOrder: number;
  hidden: boolean;
  entries: TemplateEntry[];
};
export type StoredSection = TemplateSection & {
  classroomId: string;
  academicYear: string;
  period: PeriodKey;
};

const PRINT_COLUMNS = 3;
const CUSTOM_PREFIX = "c-";

export const DEFAULT_TEMPLATE: TemplateSection[] = PERIODIC_SECTIONS.map((section, index) => ({
  key: section.key,
  title: section.title,
  lang: section.lang,
  scale: section.scale,
  sortOrder: index * 10,
  hidden: false,
  entries: section.columns.flat(),
}));

/** Id of an activity or section added by the school; default ids never use this prefix. */
export function newCustomId(): string {
  return CUSTOM_PREFIX + crypto.randomUUID().slice(0, 13);
}

export function isCustomId(id: string): boolean {
  return id.startsWith(CUSTOM_PREFIX);
}

/** One spelling per section, so an unchanged section always compares equal. */
export function normalizeSection(section: TemplateSection): TemplateSection {
  return {
    key: section.key,
    title: section.title.trim(),
    lang: section.lang,
    scale: section.scale,
    sortOrder: section.sortOrder,
    hidden: section.hidden,
    entries: section.entries.map((entry) => {
      if ("heading" in entry) return { heading: entry.heading.trim() };
      const note = entry.note?.trim();
      return {
        id: entry.id,
        label: entry.label.trim(),
        ...(note ? { note } : {}),
        ...(entry.bilingual ? { bilingual: true } : {}),
        ...(entry.hidden ? { hidden: true } : {}),
      };
    }),
  };
}

export function sameSection(a: TemplateSection | undefined, b: TemplateSection): boolean {
  return (
    a !== undefined && JSON.stringify(normalizeSection(a)) === JSON.stringify(normalizeSection(b))
  );
}

const orderOf = (row: { academicYear: string; period: PeriodKey }) =>
  `${row.academicYear}|${row.period}`;

/** Each section as last edited by the classroom at or before the period, else the default. */
export function resolveTemplate(
  stored: StoredSection[],
  target: { classroomId: string; academicYear: string; period: PeriodKey },
): TemplateSection[] {
  const latest = new Map<string, StoredSection>();
  for (const row of stored) {
    if (row.classroomId !== target.classroomId || orderOf(row) > orderOf(target)) continue;
    const known = latest.get(row.key);
    if (!known || orderOf(row) > orderOf(known)) latest.set(row.key, row);
  }
  const defaults = DEFAULT_TEMPLATE.filter((section) => !latest.has(section.key));
  return [...defaults, ...[...latest.values()].map(normalizeSection)].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key),
  );
}

const shapeOf = (entries: TemplateEntry[]) =>
  entries.map((entry) => ("heading" in entry ? "#" : entry.id)).join("|");

/** Splits activities over the paper's three columns, never ending one on a heading. */
export function splitColumns(entries: PeriodicEntry[]): PeriodicEntry[][] {
  const size = Math.ceil(entries.length / PRINT_COLUMNS);
  const columns: PeriodicEntry[][] = [];
  let start = 0;
  while (start < entries.length) {
    let end = columns.length === PRINT_COLUMNS - 1 ? entries.length : start + size;
    const last = entries[end - 1];
    if (end < entries.length && end - start > 1 && last && "heading" in last) end -= 1;
    columns.push(entries.slice(start, end));
    start = end;
  }
  return columns;
}

/** What is filled in and printed: visible sections and activities, laid out in columns. */
export function visibleSections(template: TemplateSection[]): PeriodicSection[] {
  return template.flatMap((section) => {
    if (section.hidden) return [];
    const shown = section.entries.filter((entry) => "heading" in entry || !entry.hidden);
    // A heading whose activities are all hidden has nothing to introduce.
    const entries = shown.filter((entry, index) => {
      const next = shown[index + 1];
      return !("heading" in entry) || (next !== undefined && !("heading" in next));
    });
    if (!entries.length) return [];

    const original = PERIODIC_SECTIONS.find((item) => item.key === section.key);
    let columns = splitColumns(entries);
    if (original && shapeOf(original.columns.flat()) === shapeOf(entries)) {
      // Only wording changed: keep the paper's own column breaks.
      let start = 0;
      columns = original.columns.map((column) => entries.slice(start, (start += column.length)));
    }
    return [
      { key: section.key, title: section.title, lang: section.lang, scale: section.scale, columns },
    ];
  });
}

/** One new activity per non-empty line. */
export function itemsFromLines(text: string, bilingual: boolean): TemplateItem[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((label) => ({ id: newCustomId(), label, ...(bilingual ? { bilingual: true } : {}) }));
}

/** Adds entries at the end of the section, or under one of its headings. */
export function insertEntries(
  entries: TemplateEntry[],
  added: TemplateEntry[],
  headingIndex: number | null,
): TemplateEntry[] {
  if (headingIndex === null) return [...entries, ...added];
  const next = entries.findIndex((entry, index) => index > headingIndex && "heading" in entry);
  const at = next === -1 ? entries.length : next;
  return [...entries.slice(0, at), ...added, ...entries.slice(at)];
}
