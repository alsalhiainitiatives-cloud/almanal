import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_LINE_COLOR, selectShape } from "./assessments";
import { createCoalescingSaver } from "./coalescing-saver";
import { ALL_CODES, academicYearOf, filledCount } from "./periodic";

const JAN = "#0000FF";
const MAR = "#800080";

describe("fixed shapes", () => {
  it("sets the chosen level in one click and marks its lines with the month", () => {
    expect(selectShape({ level: 0, colors: [] }, 3, JAN)).toEqual({
      level: 3,
      colors: [JAN, JAN, JAN],
    });
  });
  it("keeps the month of lines reached earlier", () => {
    const first = selectShape({ level: 0, colors: [] }, 1, JAN);
    expect(selectShape(first, 2, MAR).colors).toEqual([JAN, MAR, DEFAULT_LINE_COLOR]);
  });
  it("clears the level when the selected shape is clicked again", () => {
    const first = selectShape({ level: 0, colors: [] }, 2, JAN);
    expect(selectShape(first, 2, JAN).level).toBe(0);
  });
});

describe("periodic report", () => {
  it("has a unique storage code for every activity", () => {
    expect(new Set(ALL_CODES).size).toBe(ALL_CODES.length);
  });
  it("counts only activities that carry a level", () => {
    expect(filledCount({ "quran-01": 2, "quran-02": 0 })).toBe(1);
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
