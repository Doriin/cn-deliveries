import { describe, expect, it } from "vitest";
import { calendarDate } from "./dates";
import { canChange, canSetBackupPhone, checkOrder, orderInput, type KeptByOffice, type PortalOrder } from "./portal";
import { STATUSES } from "./status";

const order: PortalOrder = {
  senderAddress: null, recipientName: "Ana Rusu", recipientPhone: "+373 69 123 456", backupPhone: null, recipientAddress: "str. Ismail 1", recipientLocality: "Chișinău",
  weightGrams: 2000, pieces: 1, type: "PARCEL", contents: null, codAmount: 50_000, desiredDate: null, notes: "Sunați înainte",
};
const saved: KeptByOffice = {
  source: "PORTAL", senderName: null, senderPhone: null, recipientLocality: "Chișinău", weightGrams: 2000, zoneId: "zone-1", feeOverridden: false, deliveryFee: 6000,
  feeMode: "INVOICE", courierId: "courier-1", notes: "vechi",
};

describe("changing an order", () => {
  it("is possible only until the parcel is picked up", () => {
    expect(STATUSES.filter(canChange)).toEqual(["NEW", "CONFIRMED"]);
  });

  it("keeps the backup phone open while the parcel is still on its way to the recipient", () => {
    expect(STATUSES.filter((s) => !canSetBackupPhone(s))).toEqual(["DELIVERED", "REFUSED", "RETURNING", "RETURNED", "CANCELLED", "LOST"]);
  });
});

describe("orderInput", () => {
  it("leaves the price, courier and payment of a new order to the office", () => {
    expect(orderInput("client-1", order, null)).toMatchObject({ clientId: "client-1", recipientName: "Ana Rusu", zoneId: null, feeOverride: null, feeMode: null, courierId: null, notes: "Sunați înainte" });
  });

  it("keeps what the office set when the client changes other details", () => {
    const current = { ...saved, feeOverridden: true, deliveryFee: 4500, senderName: "Depozit", senderPhone: "+373 22 000 000" };
    expect(orderInput("client-1", { ...order, recipientName: "Ion" }, current)).toMatchObject({
      recipientName: "Ion", zoneId: "zone-1", feeOverride: 4500, feeMode: "INVOICE", courierId: "courier-1", senderName: "Depozit", senderPhone: "+373 22 000 000",
    });
  });

  it("calculates the price again when the place or the weight changes", () => {
    const current = { ...saved, feeOverridden: true, deliveryFee: 4500 };
    expect(orderInput("client-1", { ...order, recipientLocality: "Bălți" }, current)).toMatchObject({ zoneId: null, feeOverride: null });
    expect(orderInput("client-1", { ...order, weightGrams: 30_000 }, current)).toMatchObject({ zoneId: "zone-1", feeOverride: null });
    expect(orderInput("client-1", { ...order, recipientLocality: "chisinau" }, current)).toMatchObject({ zoneId: "zone-1", feeOverride: 4500 });
  });

  it("does not let the client change notes written by the office", () => {
    expect(orderInput("client-1", order, { ...saved, source: "MANUAL", notes: "intern" }).notes).toBe("intern");
    expect(orderInput("client-1", order, saved).notes).toBe("Sunați înainte");
  });
});

describe("checkOrder", () => {
  const today = "2026-12-09";
  const check = (o: Partial<PortalOrder>, before: Date | null = null) => checkOrder({ ...order, ...o }, today, before);

  it("accepts a complete order", () => {
    expect(check({})).toBeNull();
    expect(check({ desiredDate: calendarDate(today) })).toBeNull();
  });

  it("needs a recipient, phone, locality and address", () => {
    for (const field of ["recipientName", "recipientPhone", "recipientLocality", "recipientAddress"] as const) expect(check({ [field]: "" })).toBe("requiredFields");
  });

  it("needs a phone number the courier can call", () => {
    expect(check({ recipientPhone: "12" })).toBe("invalidPhone");
    expect(check({ recipientPhone: "fără telefon" })).toBe("invalidPhone");
    expect(check({ recipientPhone: "+40 722 123 456" })).toBeNull();
  });

  it("refuses a past delivery date, unless the order already had it", () => {
    const past = calendarDate("2026-12-08");
    expect(check({ desiredDate: past })).toBe("invalidDate");
    expect(check({ desiredDate: past }, past)).toBeNull();
  });

  it("takes a backup phone only when it is a real number", () => {
    expect(check({ backupPhone: "+373 22 111 222" })).toBeNull();
    expect(check({ backupPhone: "12" })).toBe("invalidPhone");
  });

  it("refuses numbers and texts that cannot be real", () => {
    expect(check({ codAmount: 100_000_001 })).toBe("invalidAmount");
    expect(check({ weightGrams: 1_000_001 })).toBe("invalidWeight");
    expect(check({ pieces: 1000 })).toBe("invalidPieces");
    expect(check({ notes: "x".repeat(501) })).toBe("textTooLong");
    expect(check({ type: "BOX" as PortalOrder["type"] })).toBe("requiredFields");
  });
});
