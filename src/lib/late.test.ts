import { describe, expect, it } from "vitest";
import { calendarDate } from "./dates";
import { lateness } from "./late";

const today = "2026-12-21";
const now = new Date("2026-12-21T08:00:00Z");
const day = (d: string) => calendarDate(d);

describe("lateness", () => {
  it("counts the days since the delivery date", () => {
    expect(lateness({ status: "AT_WAREHOUSE", desiredDate: day("2026-12-19"), since: now }, today)).toEqual({ kind: "date", days: 2 });
    expect(lateness({ status: "NEW", desiredDate: day("2026-12-20"), since: now }, today)).toEqual({ kind: "date", days: 1 });
  });
  it("is not late on the day itself, later, or without a date", () => {
    expect(lateness({ status: "CONFIRMED", desiredDate: day(today), since: now }, today)).toBeNull();
    expect(lateness({ status: "POSTPONED", desiredDate: day("2026-12-24"), since: now }, today)).toBeNull();
    expect(lateness({ status: "AT_WAREHOUSE", desiredDate: null, since: new Date("2026-12-01T08:00:00Z") }, today)).toBeNull();
  });
  it("a parcel sent out today is on its way, one sent out yesterday was forgotten", () => {
    expect(lateness({ status: "OUT_FOR_DELIVERY", desiredDate: day("2026-12-18"), since: now }, today)).toBeNull();
    expect(lateness({ status: "OUT_FOR_DELIVERY", desiredDate: null, since: new Date("2026-12-20T15:00:00Z") }, today)).toEqual({ kind: "road", days: 1 });
    // 23:30 on the 20th in Moldova, already the 21st nowhere that matters.
    expect(lateness({ status: "OUT_FOR_DELIVERY", desiredDate: null, since: new Date("2026-12-20T21:30:00Z") }, today)).toEqual({ kind: "road", days: 1 });
    expect(lateness({ status: "OUT_FOR_DELIVERY", desiredDate: null, since: new Date("2026-12-20T22:30:00Z") }, today)).toBeNull();
  });
  it("leaves problems, returns and closed orders to their own lists", () => {
    for (const status of ["FAILED_ATTEMPT", "ON_HOLD", "REFUSED", "RETURNING", "DELIVERED", "CANCELLED"] as const)
      expect(lateness({ status, desiredDate: day("2026-12-01"), since: new Date("2026-12-01T08:00:00Z") }, today)).toBeNull();
  });
});
