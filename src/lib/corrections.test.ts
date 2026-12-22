import { describe, expect, it } from "vitest";
import type { ShipmentStatus } from "@prisma/client";
import { checkCodChange, checkPaymentChange, courierCanUndo, deliveryPayments, diffDetails, keepsFees, undoTarget } from "./corrections";

const pay = (amount: number, method: "CASH_RECEIPT" | "CASH_NO_RECEIPT" | "CARD" = "CASH_NO_RECEIPT", receiptNo: string | null = null) => ({ amount, method, receiptNo });

describe("payment corrections", () => {
  const base = { handedOver: false, status: "OUT_FOR_DELIVERY" as ShipmentStatus, codAmount: 134900, paidOthers: 0 };
  it("accepts a fixed method, amount or receipt", () => {
    expect(checkPaymentChange({ ...base, current: pay(134900), next: pay(134900, "CASH_RECEIPT", "0042") })).toBeNull();
    expect(checkPaymentChange({ ...base, current: pay(134900), next: pay(100000) })).toBeNull();
    expect(checkPaymentChange({ ...base, current: pay(134900), next: null })).toBeNull();
  });
  it("still needs a positive amount and a receipt number for cash with receipt", () => {
    expect(checkPaymentChange({ ...base, current: pay(134900), next: pay(0) })).toBe("invalidAmount");
    expect(checkPaymentChange({ ...base, current: pay(134900), next: pay(134900, "CASH_RECEIPT") })).toBe("receiptRequired");
  });
  it("keeps cash already handed to the office: only the receipt number can change", () => {
    const handed = { ...base, handedOver: true, current: pay(134900, "CASH_RECEIPT", "11") };
    expect(checkPaymentChange({ ...handed, next: pay(134900, "CASH_RECEIPT", "12") })).toBeNull();
    expect(checkPaymentChange({ ...handed, next: pay(100000, "CASH_RECEIPT", "11") })).toBe("handedOver");
    expect(checkPaymentChange({ ...handed, next: pay(134900, "CARD") })).toBe("handedOver");
    expect(checkPaymentChange({ ...handed, next: null })).toBe("handedOver");
  });
  it("keeps a card or transfer payment the office confirmed with the bank: only the receipt number can change", () => {
    const confirmed = { ...base, confirmed: true, current: pay(134900, "CARD") };
    expect(checkPaymentChange({ ...confirmed, next: pay(134900, "CARD", "R-7") })).toBeNull();
    expect(checkPaymentChange({ ...confirmed, next: pay(100000, "CARD") })).toBe("bankConfirmed");
    expect(checkPaymentChange({ ...confirmed, next: pay(134900) })).toBe("bankConfirmed");
    expect(checkPaymentChange({ ...confirmed, next: null })).toBe("bankConfirmed");
  });
  it("never raises the payments above the COD", () => {
    const delivered = { ...base, status: "DELIVERED" as ShipmentStatus, current: pay(124000), codAmount: 124000 };
    expect(checkPaymentChange({ ...delivered, next: pay(6200000) })).toBe("paymentOverCod");
    expect(checkPaymentChange({ ...delivered, next: pay(124000, "CARD") })).toBeNull();
    expect(checkPaymentChange({ ...base, current: pay(100000), paidOthers: 34900, next: pay(100001) })).toBe("paymentOverCod");
    expect(checkPaymentChange({ ...base, current: pay(90000), paidOthers: 34900, next: pay(100000) })).toBeNull();
  });
  it("lets a payment that is already too high come down, or change its method", () => {
    const high = { ...base, status: "DELIVERED" as ShipmentStatus, current: pay(6200000), codAmount: 124000 };
    expect(checkPaymentChange({ ...high, next: pay(124000) })).toBeNull();
    expect(checkPaymentChange({ ...high, next: pay(6200000, "CARD") })).toBeNull();
  });
  it("does not leave a delivered order with less COD than it needs", () => {
    const delivered = { ...base, status: "DELIVERED" as ShipmentStatus, current: pay(134900) };
    expect(checkPaymentChange({ ...delivered, next: pay(134900, "CARD") })).toBeNull();
    expect(checkPaymentChange({ ...delivered, next: pay(100000) })).toBe("deliveredNeedsCod");
    expect(checkPaymentChange({ ...delivered, next: null })).toBe("deliveredNeedsCod");
    expect(checkPaymentChange({ ...delivered, paidOthers: 134900, next: null })).toBeNull();
  });
});

describe("order detail corrections", () => {
  it("lists only the fields that changed, treating empty and missing as the same", () => {
    const before = { recipientPhone: "+373 69 111 111", notes: null, weightGrams: 1000, desiredDate: new Date("2026-11-21T00:00:00Z") };
    const after = { recipientPhone: "+373 69 222 222", notes: "", weightGrams: 1000, desiredDate: new Date("2026-11-22T00:00:00Z") };
    expect(diffDetails(before, after, ["recipientPhone", "notes", "weightGrams", "desiredDate"])).toEqual({
      recipientPhone: ["+373 69 111 111", "+373 69 222 222"],
      desiredDate: ["2026-11-21", "2026-11-22"],
    });
  });
});

describe("a corrected COD", () => {
  const payment = (id: string, amount: number, o: { handoverId?: string; confirmedAt?: Date } = {}) => ({ id, amount, handoverId: o.handoverId ?? null, confirmedAt: o.confirmedAt ?? null });
  const delivered = { status: "DELIVERED" as ShipmentStatus, before: 124000 };
  it("takes a delivered order's payment with it, up or down, so what was collected stays equal to the COD", () => {
    const payments = [payment("p", 124000)];
    expect(checkCodChange({ ...delivered, after: 100000, payments })).toEqual({ error: null, payment: { id: "p", amount: 100000 } });
    expect(checkCodChange({ ...delivered, after: 150000, payments })).toEqual({ error: null, payment: { id: "p", amount: 150000 } });
    expect(checkCodChange({ ...delivered, after: 0, payments })).toEqual({ error: null, payment: { id: "p", amount: 0 } });
  });
  it("changes no payment when the COD stays, or already equals what was collected", () => {
    expect(checkCodChange({ ...delivered, after: 124000, payments: [payment("p", 6200000)] })).toEqual({ error: null, payment: null });
    expect(checkCodChange({ ...delivered, after: 130000, payments: [payment("p", 130000)] })).toEqual({ error: null, payment: null });
  });
  it("is refused once the money reached the office or the bank", () => {
    expect(checkCodChange({ ...delivered, after: 100000, payments: [payment("p", 124000, { handoverId: "h" })] }).error).toBe("codSettled");
    expect(checkCodChange({ ...delivered, after: 150000, payments: [payment("p", 124000, { confirmedAt: new Date() })] }).error).toBe("codSettled");
  });
  it("is refused on a delivered order with several payments, or with none to correct", () => {
    expect(checkCodChange({ ...delivered, after: 100000, payments: [payment("a", 100000), payment("b", 24000)] }).error).toBe("codSeveralPayments");
    expect(checkCodChange({ status: "DELIVERED", before: 0, after: 50000, payments: [] }).error).toBe("deliveredNeedsCod");
  });
  it("stays free before delivery, but never goes below what was already collected", () => {
    const open = { status: "AT_WAREHOUSE" as ShipmentStatus, before: 124000 };
    expect(checkCodChange({ ...open, after: 50000, payments: [] })).toEqual({ error: null, payment: null });
    expect(checkCodChange({ ...open, after: 150000, payments: [payment("p", 124000)] })).toEqual({ error: null, payment: null });
    expect(checkCodChange({ ...open, after: 100000, payments: [payment("p", 124000)] }).error).toBe("codBelowPaid");
    expect(checkCodChange({ ...open, before: 50000, after: 60000, payments: [payment("p", 124000)] })).toEqual({ error: null, payment: null });
  });
});

describe("undoing a status", () => {
  const ev = (id: string, toStatus: ShipmentStatus, minute: number, opts: { reason?: string; undone?: boolean } = {}) => ({
    id, toStatus, reason: opts.reason ?? null, createdAt: new Date(2026, 10, 21, 10, minute), undoneAt: opts.undone ? new Date() : null,
  });
  it("undoes the latest step and goes back to the one before, with its reason", () => {
    const events = [ev("a", "NEW", 0), ev("b", "OUT_FOR_DELIVERY", 1), ev("c", "FAILED_ATTEMPT", 2, { reason: "NO_ANSWER" }), ev("d", "DELIVERED", 3)];
    expect(undoTarget(events, "DELIVERED")).toEqual({ event: events[3], back: "FAILED_ATTEMPT", reason: "NO_ANSWER" });
  });
  it("skips steps already undone, so it can go back more than once", () => {
    const events = [ev("a", "NEW", 0), ev("b", "CONFIRMED", 1), ev("c", "PICKED_UP", 2, { undone: true })];
    expect(undoTarget(events, "CONFIRMED")?.back).toBe("NEW");
  });
  it("never undoes the order's first step, or a step that no longer matches the order", () => {
    expect(undoTarget([ev("a", "NEW", 0)], "NEW")).toBeNull();
    expect(undoTarget([ev("a", "NEW", 0), ev("b", "CONFIRMED", 1)], "PICKED_UP")).toBeNull();
  });
});

describe("undoing a delivery", () => {
  const delivered = { userId: "andrei", createdAt: new Date("2026-12-11T10:05:00Z") };
  const p = (id: string, at: string, opts: { by?: string; handover?: string } = {}) => ({
    id, recordedById: opts.by ?? "andrei", collectedAt: new Date(at), handoverId: opts.handover ?? null,
  });
  it("finds the payments taken with the delivery: same person, within two minutes", () => {
    const payments = [p("with", "2026-12-11T10:04:30Z"), p("earlier", "2026-12-11T09:00:00Z"), p("office", "2026-12-11T10:05:00Z", { by: "elena" })];
    expect(deliveryPayments(delivered, payments).map((x) => x.id)).toEqual(["with"]);
  });
  it("leaves cash the office already received", () => {
    expect(deliveryPayments(delivered, [p("handed", "2026-12-11T10:05:00Z", { handover: "h1" })])).toEqual([]);
  });
  it("leaves a card or transfer payment the office confirmed with the bank", () => {
    expect(deliveryPayments(delivered, [{ ...p("bank", "2026-12-11T10:05:00Z"), confirmedAt: new Date("2026-12-11T12:00:00Z") }])).toEqual([]);
  });
  it("finds nothing for a step without a person", () => {
    expect(deliveryPayments({ ...delivered, userId: null }, [{ ...p("x", "2026-12-11T10:05:00Z"), recordedById: null }])).toEqual([]);
  });
});

describe("fees of an edited order", () => {
  const order = { clientId: "c1", zoneId: "z1", weightGrams: 2000, deliveryFee: 6000, feeOverridden: false };
  const next = { clientId: "c1", zoneId: "z1", weightGrams: 2000, feeOverride: null };
  it("keeps the charged fee when only other details change", () => {
    expect(keepsFees(order, next)).toBe(true);
    expect(keepsFees({ ...order, feeOverridden: true, deliveryFee: 5000 }, { ...next, feeOverride: 5000 })).toBe(true);
  });
  it("prices again when the client, zone or weight changed", () => {
    expect(keepsFees(order, { ...next, clientId: "c2" })).toBe(false);
    expect(keepsFees(order, { ...next, zoneId: "z2" })).toBe(false);
    expect(keepsFees(order, { ...next, zoneId: null })).toBe(false);
    expect(keepsFees(order, { ...next, weightGrams: 7000 })).toBe(false);
  });
  it("takes a fee typed by hand, or the calculated one when the typed fee is removed", () => {
    expect(keepsFees(order, { ...next, feeOverride: 5000 })).toBe(false);
    expect(keepsFees({ ...order, feeOverridden: true, deliveryFee: 5000 }, { ...next, feeOverride: 4500 })).toBe(false);
    expect(keepsFees({ ...order, feeOverridden: true, deliveryFee: 5000 }, next)).toBe(false);
  });
});

describe("a driver taking back a reason tapped by mistake", () => {
  const at = new Date("2026-12-19T10:00:00Z");
  const step = (o: Partial<{ toStatus: ShipmentStatus; userId: string | null; createdAt: Date }> = {}) => ({ toStatus: "FAILED_ATTEMPT" as ShipmentStatus, userId: "andrei", createdAt: at, ...o });
  const after = (s: number) => new Date(at.getTime() + s * 1000);

  it("is allowed right after their own failed or refused delivery", () => {
    expect(courierCanUndo(step(), "andrei", after(5))).toBe(true);
    expect(courierCanUndo(step({ toStatus: "REFUSED" }), "andrei", after(90))).toBe(true);
  });
  it("is not allowed after two minutes", () => {
    expect(courierCanUndo(step(), "andrei", after(120))).toBe(true);
    expect(courierCanUndo(step(), "andrei", after(121))).toBe(false);
  });
  it("is not allowed for another person's step or for other steps", () => {
    expect(courierCanUndo(step({ userId: "mihai" }), "andrei", after(5))).toBe(false);
    expect(courierCanUndo(step({ userId: null }), "andrei", after(5))).toBe(false);
    expect(courierCanUndo(step({ toStatus: "DELIVERED" }), "andrei", after(5))).toBe(false);
    expect(courierCanUndo(step({ toStatus: "PICKED_UP" }), "andrei", after(5))).toBe(false);
  });
});
