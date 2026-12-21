import { describe, expect, it } from "vitest";
import { dayText, monthWeeks, parseDayText, sameDayIn } from "./dateText";

const TODAY = "2026-12-21";

describe("dates as typed", () => {
  it("shows a day the way it is written here", () => {
    expect(dayText("2026-12-05")).toBe("05.12.2026");
    expect(dayText("")).toBe("");
    expect(dayText("2026-02-31")).toBe("");
  });

  it("reads the usual ways of typing a date", () => {
    for (const text of ["24.12.2026", "24/12/2026", "24-12-2026", "24 12 26", "24.12.26", "24.12", "2412", "24122026", " 24.12. ", "2026-12-24"]) {
      expect(parseDayText(text, TODAY), text).toBe("2026-12-24");
    }
  });

  it("takes the closest year when none is typed", () => {
    expect(parseDayText("3.1", TODAY)).toBe("2027-01-03");
    expect(parseDayText("28.12", "2027-01-04")).toBe("2026-12-28");
    expect(parseDayText("29.2", TODAY)).toBeNull();
  });

  it("refuses what is not a date", () => {
    for (const text of ["", "24", "31.02.2026", "24.13", "azi", "1.2.3.4", "24.12.026"]) expect(parseDayText(text, TODAY), text).toBeNull();
  });
});

describe("calendar", () => {
  it("lays a month out in weeks from Monday", () => {
    const weeks = monthWeeks("2026-12");
    expect(weeks[0]![0]).toBe("2026-11-30");
    expect(weeks.at(-1)!.at(-1)).toBe("2027-01-03");
    expect(weeks).toHaveLength(5);
    expect(monthWeeks("2027-02")).toHaveLength(4);
  });

  it("keeps the day when the month changes, or takes the last one", () => {
    expect(sameDayIn("2026-01-15", "2026-02")).toBe("2026-02-15");
    expect(sameDayIn("2026-01-31", "2026-02")).toBe("2026-02-28");
  });
});
