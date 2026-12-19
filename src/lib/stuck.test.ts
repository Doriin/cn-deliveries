import { describe, expect, it } from "vitest";
import { stuckReason } from "./stuck";

const now = new Date("2026-12-19T10:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe("a parcel that is stuck", () => {
  it("is stuck after the third failed delivery", () => {
    expect(stuckReason({ status: "FAILED_ATTEMPT", attempts: 3, since: daysAgo(0) }, now)).toBe("attempts");
    expect(stuckReason({ status: "AT_WAREHOUSE", attempts: 3, since: daysAgo(0) }, now)).toBe("attempts");
    expect(stuckReason({ status: "FAILED_ATTEMPT", attempts: 2, since: daysAgo(0) }, now)).toBeNull();
  });
  it("is stuck after five days in the depot", () => {
    expect(stuckReason({ status: "AT_WAREHOUSE", attempts: 0, since: daysAgo(5) }, now)).toBe("days");
    expect(stuckReason({ status: "AT_WAREHOUSE", attempts: 0, since: daysAgo(4) }, now)).toBeNull();
  });
  it("is not stuck while on its way, waiting for a set day, or closed", () => {
    expect(stuckReason({ status: "OUT_FOR_DELIVERY", attempts: 3, since: daysAgo(9) }, now)).toBeNull();
    expect(stuckReason({ status: "POSTPONED", attempts: 0, since: daysAgo(9) }, now)).toBeNull();
    expect(stuckReason({ status: "RETURNING", attempts: 4, since: daysAgo(9) }, now)).toBeNull();
    expect(stuckReason({ status: "DELIVERED", attempts: 3, since: daysAgo(9) }, now)).toBeNull();
  });
});
