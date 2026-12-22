import { describe, expect, it } from "vitest";
import { allowedNext, checkCodPayment, codDue, FINAL_STATUSES, PICKED_UP_STATUSES, TRANSITIONS, validateTransition, wasPickedUp } from "./status";

describe("codDue", () => {
  it("is what is left to collect on a parcel still on its way", () => {
    expect(codDue("OUT_FOR_DELIVERY", 134900, 0)).toBe(134900);
    expect(codDue("AT_WAREHOUSE", 134900, 34900)).toBe(100000);
    expect(codDue("DELIVERED", 134900, 134900)).toBe(0);
  });
  it("is nothing when the delivery failed, is blocked, or the parcel goes back", () => {
    for (const s of ["FAILED_ATTEMPT", "ON_HOLD", "REFUSED", "RETURNING", "RETURNED", "CANCELLED"] as const) expect(codDue(s, 134900, 0)).toBe(0);
  });
});

describe("checkCodPayment", () => {
  const pay = { status: "OUT_FOR_DELIVERY" as const, codAmount: 52000, paid: 0 };
  it("takes what is left to collect, also in parts", () => {
    expect(checkCodPayment({ ...pay, amount: 52000 })).toBeNull();
    expect(checkCodPayment({ ...pay, paid: 20000, amount: 32000 })).toBeNull();
  });
  it("refuses more than is left: a mistyped amount or a second full payment", () => {
    expect(checkCodPayment({ ...pay, amount: 520000 })).toBe("amountTooHigh");
    expect(checkCodPayment({ ...pay, paid: 20000, amount: 52000 })).toBe("amountTooHigh");
    expect(checkCodPayment({ ...pay, paid: 52000, amount: 52000 })).toBe("codNotDue");
    expect(checkCodPayment({ ...pay, amount: 0 })).toBe("invalidAmount");
  });
  it("refuses a payment on a closed parcel or one whose COD is not due", () => {
    for (const status of ["CANCELLED", "RETURNED", "DELIVERED", "FAILED_ATTEMPT", "ON_HOLD", "REFUSED", "RETURNING"] as const) {
      expect(checkCodPayment({ ...pay, status, amount: 52000 })).toBe("codNotDue");
    }
    expect(checkCodPayment({ ...pay, codAmount: 0, amount: 100 })).toBe("codNotDue");
  });
});

const base = { codAmount: 0, codPaid: 0 };

describe("validateTransition", () => {
  it("allows the main flow", () => {
    expect(validateTransition({ ...base, from: "NEW", to: "CONFIRMED" })).toBeNull();
    expect(validateTransition({ ...base, from: "CONFIRMED", to: "PICKED_UP" })).toBeNull();
    expect(validateTransition({ ...base, from: "PICKED_UP", to: "AT_WAREHOUSE" })).toBeNull();
    expect(validateTransition({ ...base, from: "AT_WAREHOUSE", to: "OUT_FOR_DELIVERY" })).toBeNull();
    expect(validateTransition({ ...base, from: "OUT_FOR_DELIVERY", to: "DELIVERED" })).toBeNull();
  });
  it("rejects invalid jumps and final states", () => {
    expect(validateTransition({ ...base, from: "NEW", to: "DELIVERED" })).toBe("invalidTransition");
    expect(validateTransition({ ...base, from: "DELIVERED", to: "NEW" })).toBe("invalidTransition");
    expect(validateTransition({ ...base, from: "PICKED_UP", to: "CANCELLED" })).toBe("invalidTransition");
    expect(validateTransition({ ...base, from: "NEW", to: "NEW" })).toBe("sameStatus");
  });
  it("lets a parcel go straight back to the sender once it could not be delivered", () => {
    for (const from of ["FAILED_ATTEMPT", "REFUSED", "AT_WAREHOUSE", "ON_HOLD", "POSTPONED", "RETURNING"] as const) {
      expect(validateTransition({ ...base, from, to: "RETURNED", pickedUp: true })).toBeNull();
    }
    for (const from of ["NEW", "CONFIRMED", "PICKED_UP", "OUT_FOR_DELIVERY"] as const) {
      expect(validateTransition({ ...base, from, to: "RETURNED" })).toBe("invalidTransition");
    }
  });
  it("requires a reason for failed attempts and holds", () => {
    expect(validateTransition({ ...base, from: "OUT_FOR_DELIVERY", to: "FAILED_ATTEMPT" })).toBe("reasonRequired");
    expect(validateTransition({ ...base, from: "OUT_FOR_DELIVERY", to: "FAILED_ATTEMPT", reason: "NO_ANSWER" })).toBeNull();
    expect(validateTransition({ ...base, from: "NEW", to: "ON_HOLD", reason: "BOGUS" })).toBe("reasonRequired");
  });
  it("requires a new date when postponing", () => {
    expect(validateTransition({ ...base, from: "AT_WAREHOUSE", to: "POSTPONED" })).toBe("dateRequired");
    const postpone = (day: string, today = "2026-12-22") => validateTransition({ ...base, from: "AT_WAREHOUSE", to: "POSTPONED", newDate: new Date(`${day}T00:00:00Z`), today });
    expect(postpone("2026-12-22")).toBeNull();
    expect(postpone("2026-12-23")).toBeNull();
    expect(postpone("2026-12-21")).toBe("invalidDate");
    expect(postpone("2000-01-02")).toBe("invalidDate");
  });
  it("cancels or confirms a blocked order only if it was never picked up", () => {
    expect(validateTransition({ ...base, from: "ON_HOLD", to: "CANCELLED", reason: null })).toBeNull();
    expect(validateTransition({ ...base, from: "ON_HOLD", to: "CONFIRMED", pickedUp: false })).toBeNull();
    expect(validateTransition({ ...base, from: "ON_HOLD", to: "CANCELLED", pickedUp: true })).toBe("cancelAfterPickup");
    expect(validateTransition({ ...base, from: "ON_HOLD", to: "CONFIRMED", pickedUp: true })).toBe("invalidTransition");
    expect(validateTransition({ ...base, from: "ON_HOLD", to: "RETURNED", pickedUp: true })).toBeNull();
    expect(allowedNext("ON_HOLD", true)).not.toContain("CANCELLED");
    expect(allowedNext("ON_HOLD", false)).toEqual(expect.arrayContaining(["CANCELLED", "CONFIRMED"]));
    expect(allowedNext("NEW", false)).toContain("CANCELLED");
  });
  it("neither returns, delivers nor loses a blocked order that was never picked up", () => {
    expect(allowedNext("ON_HOLD", false)).toEqual(["CONFIRMED", "PICKED_UP", "CANCELLED"]);
    for (const to of ["RETURNED", "RETURNING", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "LOST"] as const)
      expect(validateTransition({ ...base, from: "ON_HOLD", to, pickedUp: false })).toBe("notPickedUp");
    expect(validateTransition({ ...base, from: "ON_HOLD", to: "DELIVERED", pickedUp: false })).toBe("invalidTransition");
    expect(allowedNext("ON_HOLD", true)).toEqual(["PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "RETURNING", "RETURNED", "LOST"]);
  });
  it("knows from the history whether the parcel was picked up, ignoring undone steps", () => {
    const at = null;
    expect(wasPickedUp([{ toStatus: "NEW", undoneAt: at }, { toStatus: "ON_HOLD", undoneAt: at }])).toBe(false);
    expect(wasPickedUp([{ toStatus: "NEW", undoneAt: at }, { toStatus: "PICKED_UP", undoneAt: new Date() }, { toStatus: "ON_HOLD", undoneAt: at }])).toBe(false);
    expect(wasPickedUp([{ toStatus: "NEW", undoneAt: at }, { toStatus: "AT_WAREHOUSE", undoneAt: at }, { toStatus: "ON_HOLD", undoneAt: at }])).toBe(true);
  });
  it("requires COD to be collected before delivery", () => {
    expect(validateTransition({ from: "OUT_FOR_DELIVERY", to: "DELIVERED", codAmount: 50000, codPaid: 0 })).toBe("codNotCollected");
    expect(validateTransition({ from: "OUT_FOR_DELIVERY", to: "DELIVERED", codAmount: 50000, codPaid: 50000 })).toBeNull();
  });
});

describe("a lost parcel", () => {
  it("can be marked lost by the office while CN Deliveries has it", () => {
    for (const from of ["PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT", "POSTPONED", "ON_HOLD", "REFUSED", "RETURNING"] as const) {
      expect(TRANSITIONS[from]).toContain("LOST");
    }
    expect(TRANSITIONS.NEW).not.toContain("LOST");
    expect(TRANSITIONS.DELIVERED).not.toContain("LOST");
  });
  it("is closed, owes no COD and was picked up", () => {
    expect(TRANSITIONS.LOST).toEqual([]);
    expect(FINAL_STATUSES).toContain("LOST");
    expect(codDue("LOST", 50_000, 0)).toBe(0);
    expect(PICKED_UP_STATUSES).toContain("LOST");
  });
});
