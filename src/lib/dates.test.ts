import { describe, expect, it } from "vitest";
import { addDays, isDay, isMonth, monthBounds, shiftMonth, todayMD } from "./dates";

describe("delivery calendar dates", () => {
  it("uses Chișinău midnight for today and tomorrow across the new year", () => {
    const beforeMidnight = todayMD(new Date("2026-12-31T21:59:59Z"));
    const afterMidnight = todayMD(new Date("2026-12-31T22:00:00Z"));

    expect(beforeMidnight).toBe("2026-12-31");
    expect(addDays(beforeMidnight, 1)).toBe(afterMidnight);
    expect(afterMidnight).toBe("2027-01-01");
    expect(addDays(afterMidnight, 1)).toBe("2027-01-02");
  });

  it("accepts actual calendar dates", () => {
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("2026-13-01")).toBe(false);
  });
});

describe("months", () => {
  it("accepts real months only", () => {
    expect(isMonth("2026-12")).toBe(true);
    for (const v of ["2026-13", "2026-00", "2026-1", "0000-01", "", undefined]) expect(isMonth(v)).toBe(false);
  });
  it("moves across the year end", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("starts and ends at Moldova midnight, winter and summer", () => {
    expect(monthBounds("2026-12")).toEqual({ start: new Date("2026-11-30T22:00:00Z"), end: new Date("2026-12-31T22:00:00Z") });
    expect(monthBounds("2026-07")).toEqual({ start: new Date("2026-06-30T21:00:00Z"), end: new Date("2026-07-31T21:00:00Z") });
  });
});
