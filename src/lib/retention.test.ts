import { describe, expect, it } from "vitest";
import { removalCutoff, withoutPersonalValues } from "./retention";

describe("removalCutoff", () => {
  it("is 12 months back", () => {
    expect(removalCutoff(new Date("2026-12-19T03:30:00Z")).toISOString()).toBe("2025-12-19T03:30:00.000Z");
    expect(removalCutoff(new Date("2026-06-15T10:00:00Z")).toISOString()).toBe("2025-06-15T10:00:00.000Z");
  });
});

describe("withoutPersonalValues", () => {
  it("drops what was typed for a person, keeps that it changed and everything else", () => {
    const data = { recipientPhone: ["+37369111222", "+37369333444"], recipientAddress: ["str. Ismail 1", "str. Ismail 2"], notes: [null, "code 12"], recipientNote: ["interfon 24", "interfon 25"], weightGrams: [1000, 1500], codAmount: [0, 85000] };
    expect(withoutPersonalValues(data)).toEqual({ recipientPhone: [null, null], recipientAddress: [null, null], notes: [null, null], recipientNote: [null, null], weightGrams: [1000, 1500], codAmount: [0, 85000] });
  });
  it("leaves payment records alone", () => {
    const payment = { before: { amount: 85000, method: "CASH", receiptNo: null } };
    expect(withoutPersonalValues(payment)).toEqual(payment);
    expect(withoutPersonalValues(null)).toBeNull();
  });
});
