import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_LINE_COLOR, selectShape } from "./assessments";
import { createCoalescingSaver } from "./coalescing-saver";
import { academicYearOf, filledCount, sectionCodes } from "./periodic";
import {
  DEFAULT_TEMPLATE,
  insertEntries,
  itemsFromLines,
  normalizeSection,
  resolveTemplate,
  splitColumns,
  visibleSections,
  type StoredSection,
} from "./periodic-sections";
import { PERIODIC_SECTIONS } from "./periodic-template";

const JAN = "#0000FF";
const MAR = "#800080";

const blank = () => ({
  performanceLevel: 0 as const,
  growthLevel: 0 as const,
  performanceColors: [],
  growthColors: [],
});

describe("one shape for performance and growth", () => {
  it("records both in one click and marks the lines with the month", () => {
    expect(selectShape(blank(), 3, JAN)).toEqual({
      performanceLevel: 3,
      growthLevel: 3,
      performanceColors: [JAN, JAN, JAN],
      growthColors: [JAN, JAN, JAN],
    });
  });
  it("keeps the month of lines reached earlier", () => {
    const next = selectShape(selectShape(blank(), 1, JAN), 2, MAR);
    expect(next.performanceColors).toEqual([JAN, MAR, DEFAULT_LINE_COLOR]);
    expect(next.growthColors).toEqual([JAN, MAR, DEFAULT_LINE_COLOR]);
  });
  it("clears both when the selected shape is clicked again", () => {
    const next = selectShape(selectShape(blank(), 2, JAN), 2, JAN);
    expect([next.performanceLevel, next.growthLevel]).toEqual([0, 0]);
  });
  it("unifies an older evaluation whose two levels differ instead of clearing it", () => {
    const next = selectShape({ ...blank(), performanceLevel: 3, growthLevel: 1 }, 3, JAN);
    expect([next.performanceLevel, next.growthLevel]).toEqual([3, 3]);
  });
});

describe("report activities per classroom", () => {
  const quran = DEFAULT_TEMPLATE.find((section) => section.key === "quran")!;
  const target = { classroomId: "blue", academicYear: "2026-2027", period: "t1p2" } as const;
  const stored = (change: Partial<StoredSection>): StoredSection => ({ ...quran, ...target, ...change });
  const titleFor = (rows: StoredSection[], at: Parameters<typeof resolveTemplate>[1]) =>
    resolveTemplate(rows, at).find((section) => section.key === "quran")?.title;

  it("keeps the approved paper report when nothing was edited", () => {
    expect(visibleSections(resolveTemplate([], target))).toEqual(PERIODIC_SECTIONS);
  });
  it("has a unique storage code for every activity", () => {
    const codes = PERIODIC_SECTIONS.flatMap(sectionCodes);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it("applies a classroom's edit to it only, from that period onwards", () => {
    const rows = [stored({ title: "جديد" })];
    expect(titleFor(rows, target)).toBe("جديد");
    expect(titleFor(rows, { ...target, period: "t2p1" })).toBe("جديد");
    expect(titleFor(rows, { ...target, period: "t1p1" })).toBe(quran.title);
    expect(titleFor(rows, { ...target, classroomId: "red" })).toBe(quran.title);
  });
  it("uses the latest edit across school years", () => {
    const rows = [
      stored({ title: "حديث", academicYear: "2027-2028", period: "t1p1" }),
      stored({ title: "قديم", period: "t2p2" }),
    ];
    expect(titleFor(rows, { ...target, academicYear: "2027-2028" })).toBe("حديث");
  });
  it("leaves hidden activities and sections out of the report", () => {
    const [first, ...rest] = quran.entries;
    const section = { ...quran, entries: [{ ...first!, hidden: true }, ...rest] };
    const codes = visibleSections([section]).flatMap(sectionCodes);
    expect(codes).not.toContain("quran-01");
    expect(codes).toHaveLength(quran.entries.length - 1);
    expect(visibleSections([{ ...quran, hidden: true }])).toEqual([]);
  });
  it("prints every activity once, and never ends a column on a heading", () => {
    const entries = [{ heading: "أ" }, ...itemsFromLines("1\n2\n3\n4\n5", false)];
    entries.splice(2, 0, { heading: "ب" });
    const columns = splitColumns(entries);
    expect(columns.flat()).toEqual(entries);
    expect(columns.length).toBeLessThanOrEqual(3);
    for (const column of columns) expect(column.at(-1)).not.toHaveProperty("heading");
  });
  it("adds new activities under the chosen heading", () => {
    const entries = [{ heading: "أ" }, { id: "x", label: "x" }, { heading: "ب" }];
    const added = [{ id: "y", label: "y" }];
    expect(insertEntries(entries, added, 0)[2]).toEqual(added[0]);
    expect(insertEntries(entries, added, null).at(-1)).toEqual(added[0]);
  });
  it("turns each non-empty line into one activity", () => {
    expect(itemsFromLines(" الضحى \n\nالليل", false).map((item) => item.label)).toEqual([
      "الضحى",
      "الليل",
    ]);
  });
  it("compares equal after the database reorders keys", () => {
    const reordered = { note: "ن", label: " ب ", id: "a" };
    expect(JSON.stringify(normalizeSection({ ...quran, entries: [reordered] }).entries)).toBe(
      JSON.stringify([{ id: "a", label: "ب", note: "ن" }]),
    );
  });
});

describe("periodic report", () => {
  it("counts only activities that carry a level", () => {
    expect(filledCount({ "quran-01": 2, "quran-02": 0 }, ["quran-01", "quran-02", "x"])).toBe(1);
  });
  it("puts December and the following March in the same school year", () => {
    expect(academicYearOf(new Date(2026, 11, 28))).toBe("2026-2027");
    expect(academicYearOf(new Date(2027, 2, 1))).toBe("2026-2027");
  });
});

describe("autosave", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const merge = (a: Record<string, number>, b: Record<string, number>) => ({ ...a, ...b });

  it("sends quick successive edits as one request", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createCoalescingSaver({ save, merge });
    saver.schedule("child", { a: 1 });
    saver.schedule("child", { b: 2 });
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ a: 1, b: 2 }, "child");
  });
  it("keeps a failed edit and sends it again on retry", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const saver = createCoalescingSaver({ save, merge });
    saver.schedule("child", { a: 1 });
    await vi.runAllTimersAsync();
    expect(saver.hasPending()).toBe(true);
    expect(await saver.flush()).toBe(true);
    expect(save).toHaveBeenLastCalledWith({ a: 1 }, "child");
  });
  it("sends an edit made while a save is running", async () => {
    let finish = () => {};
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)))
      .mockResolvedValue(undefined);
    const saver = createCoalescingSaver({ save, merge });
    saver.schedule("child", { a: 1 });
    await vi.advanceTimersByTimeAsync(500);
    saver.schedule("child", { a: 2 });
    await vi.advanceTimersByTimeAsync(500);
    finish();
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenLastCalledWith({ a: 2 }, "child");
    expect(saver.hasPending()).toBe(false);
  });
});
