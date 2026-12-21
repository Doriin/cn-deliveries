import { describe, expect, it } from "vitest";
import { applyVolume, awaitingBank, checkPayout, checkReceipt, clientLedger, formatPercent, needsBankCheck, orderEffect, parsePercent, payableNow, splitPayout, summarize, type OrderRow, type PayoutRow } from "./accounts";

const order = (o: Partial<OrderRow> = {}): OrderRow => ({
  id: "o1", trackingNo: "CN-261201-0001", recipientName: "Ana", status: "DELIVERED", closedAt: new Date("2026-12-01T10:00:00Z"),
  codPaid: 100_000, deliveryFee: 7_000, volumeFee: null, feeMode: "DEDUCT_FROM_COD", codFeeBps: 100, ...o,
});
const payout = (p: Partial<PayoutRow> = {}): PayoutRow => ({
  id: "p1", amount: 50_000, createdAt: new Date("2026-12-02T10:00:00Z"), ...p,
});

describe("orderEffect", () => {
  it("takes the delivery fee and 1% off the money when the client pays by deduction", () => {
    expect(orderEffect(order())).toEqual({ collected: 100_000, deliveryFee: 7_000, commission: 1_000, balance: 92_000, invoice: 0 });
  });
  it("owes the full amount and invoices the delivery fee and 1% when the client pays monthly", () => {
    expect(orderEffect(order({ feeMode: "INVOICE" }))).toEqual({ collected: 100_000, deliveryFee: 7_000, commission: 1_000, balance: 100_000, invoice: 8_000 });
  });
  it("charges a returned parcel the delivery fee without the 1%", () => {
    expect(orderEffect(order({ status: "RETURNED", codPaid: 0 }))).toEqual({ collected: 0, deliveryFee: 7_000, commission: 0, balance: -7_000, invoice: 0 });
    expect(orderEffect(order({ status: "RETURNED", codPaid: 0, feeMode: "INVOICE" }))).toMatchObject({ balance: 0, invoice: 7_000 });
  });
  it("owes nothing for money taken on a parcel that came back", () => {
    expect(orderEffect(order({ status: "RETURNED", codPaid: 100_000 }))).toMatchObject({ collected: 0, commission: 0, balance: -7_000 });
  });
  it("charges only the delivery fee when there is nothing to collect", () => {
    expect(orderEffect(order({ codPaid: 0 }))).toMatchObject({ commission: 0, balance: -7_000 });
  });
  it("leaves orders still in progress or cancelled out of the account", () => {
    for (const status of ["NEW", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT", "REFUSED", "RETURNING", "CANCELLED"] as const) expect(orderEffect(order({ status }))).toBeNull();
  });
  it("rounds the percentage to whole bani and follows the order's own rate", () => {
    expect(orderEffect(order({ codPaid: 12_350 }))!.commission).toBe(124);
    expect(orderEffect(order({ codFeeBps: 0 }))!.commission).toBe(0);
    expect(orderEffect(order({ codFeeBps: 150 }))!.commission).toBe(1_500);
  });
});

describe("splitPayout", () => {
  it("uses the courier's cash when there is enough", () => {
    expect(splitPayout(50_000, 80_000)).toEqual({ fromCash: 50_000, fromOffice: 0 });
  });
  it("takes the missing part from the office", () => {
    expect(splitPayout(50_000, 30_000)).toEqual({ fromCash: 30_000, fromOffice: 20_000 });
  });
  it("takes everything from the office when the courier has no cash", () => {
    expect(splitPayout(50_000, 0)).toEqual({ fromCash: 0, fromOffice: 50_000 });
    expect(splitPayout(50_000, -10_000)).toEqual({ fromCash: 0, fromOffice: 50_000 });
  });
});

describe("checkPayout", () => {
  it("allows up to what can be paid now", () => {
    expect(checkPayout({ amount: 92_000, payable: 92_000, expected: 92_000 })).toBeNull();
  });
  it("refuses an empty or negative amount", () => {
    expect(checkPayout({ amount: 0, payable: 92_000, expected: 92_000 })).toBe("invalidAmount");
    expect(checkPayout({ amount: -1, payable: 92_000, expected: 92_000 })).toBe("invalidAmount");
  });
  it("refuses more than can be paid now", () => {
    expect(checkPayout({ amount: 92_001, payable: 92_000, expected: 92_000 })).toBe("payoutTooBig");
  });
  it("refuses when the amount changed since it was shown, so a repeated tap pays once", () => {
    expect(checkPayout({ amount: 10_000, payable: 82_000, expected: 92_000 })).toBe("balanceChanged");
  });
});

describe("checkReceipt", () => {
  it("takes up to what the client owes in the balance", () => {
    expect(checkReceipt({ amount: 7_000, balance: -7_000 })).toBeNull();
    expect(checkReceipt({ amount: 3_000, balance: -7_000 })).toBeNull();
  });
  it("never turns a payment from the client into money we owe them", () => {
    expect(checkReceipt({ amount: 7_001, balance: -7_000 })).toBe("receiptTooBig");
    // A client on a monthly invoice: the invoice is not in the balance, so there is nothing to cover here.
    expect(checkReceipt({ amount: 8_000, balance: 0 })).toBe("receiptTooBig");
    expect(checkReceipt({ amount: 8_000, balance: 100_000 })).toBe("receiptTooBig");
  });
  it("refuses an empty or negative amount", () => {
    expect(checkReceipt({ amount: 0, balance: -7_000 })).toBe("invalidAmount");
    expect(checkReceipt({ amount: -1, balance: -7_000 })).toBe("invalidAmount");
  });
});

describe("money waiting for the bank", () => {
  it("asks the office to confirm card and transfer payments, not cash", () => {
    expect(needsBankCheck("CARD")).toBe(true);
    expect(needsBankCheck("TRANSFER")).toBe(true);
    expect(needsBankCheck("CASH_RECEIPT")).toBe(false);
    expect(needsBankCheck("CASH_NO_RECEIPT")).toBe(false);
  });
  it("adds up what delivered orders still wait for", () => {
    expect(awaitingBank([order({ codPending: 30_000 }), order({ id: "o2", codPending: 0 }), order({ id: "o3" })])).toBe(30_000);
  });
  it("leaves out parcels that came back and orders still open", () => {
    expect(awaitingBank([order({ status: "RETURNED", codPending: 30_000 }), order({ status: "OUT_FOR_DELIVERY", codPending: 5_000 })])).toBe(0);
  });
  it("pays now only what is not waiting for the bank", () => {
    expect(payableNow(92_000, 30_000)).toBe(62_000);
    expect(payableNow(20_000, 30_000)).toBe(0);
    expect(payableNow(-7_000, 0)).toBe(0);
  });
});

describe("clientLedger", () => {
  it("runs the balance through orders and reimbursements in date order", () => {
    const lines = clientLedger([order(), order({ id: "o2", status: "RETURNED", codPaid: 0, closedAt: new Date("2026-12-03T10:00:00Z") }), order({ id: "o3", status: "NEW" })], [payout()]);
    expect(lines.map((l) => [l.id, l.change, l.balance])).toEqual([["o1", 92_000, 92_000], ["p1", -50_000, 42_000], ["o2", -7_000, 35_000]]);
  });
  it("gives the money back to the balance when a reimbursement is cancelled", () => {
    const lines = clientLedger([order()], [payout(), payout({ id: "p2", amount: -50_000, createdAt: new Date("2026-12-04T10:00:00Z") })]);
    expect(lines.at(-1)!.balance).toBe(92_000);
  });
});

describe("summarize", () => {
  const lines = clientLedger(
    [
      order({ closedAt: new Date("2026-11-10T10:00:00Z") }),
      order({ id: "o2", feeMode: "INVOICE" }),
      order({ id: "o3", feeMode: "INVOICE", status: "RETURNED", codPaid: 0, closedAt: new Date("2026-12-05T10:00:00Z") }),
      order({ id: "o4", closedAt: new Date("2027-01-01T10:00:00Z") }),
    ],
    [payout()],
  );
  const dec = summarize(lines, new Date("2026-11-30T22:00:00Z"), new Date("2026-12-31T22:00:00Z"));
  it("opens with the balance before the month and closes with the balance after it", () => {
    expect(dec.opening).toBe(92_000);
    expect(dec.closing).toBe(142_000);
    expect(dec.lines.map((l) => l.id)).toEqual(["o2", "p1", "o3"]);
  });
  it("adds up the month, with only monthly-invoice orders on the invoice", () => {
    expect(dec).toMatchObject({ collected: 100_000, deliveryFees: 14_000, commission: 1_000, reimbursed: 50_000, invoice: 15_000, invoiceOrders: 2 });
  });
  it("keeps the opening balance through a month with no movement", () => {
    expect(summarize(lines, new Date("2027-02-01T00:00:00Z"), new Date("2027-03-01T00:00:00Z"))).toMatchObject({ lines: [], opening: 234_000, closing: 234_000 });
  });
});

describe("volume price", () => {
  const CITY = { deliveryFee: 6_000, volumeFee: 5_500 };
  const SUBURB = { deliveryFee: 7_000, volumeFee: 6_500 };
  const REST = { deliveryFee: 9_000, volumeFee: null };
  const many = (n: number, o: Partial<OrderRow>) => Array.from({ length: n }, () => order({ codPaid: 0, ...o }));
  const fees = (orders: OrderRow[]) => [...new Set(applyVolume(orders).map((o) => o.deliveryFee))];

  it("leaves prices alone up to 150 orders", () => {
    expect(fees(many(150, CITY))).toEqual([6_000]);
  });
  it("applies to every order of the month from the 151st", () => {
    expect(fees(many(151, CITY))).toEqual([5_500]);
  });
  it("counts Chișinău and suburbs together", () => {
    expect(fees([...many(100, CITY), ...many(51, SUBURB)])).toEqual([5_500, 6_500]);
    expect(fees([...many(100, CITY), ...many(50, SUBURB)])).toEqual([6_000, 7_000]);
  });
  it("neither counts nor discounts the rest of Moldova", () => {
    expect(fees([...many(150, CITY), ...many(40, REST)])).toEqual([6_000, 9_000]);
    expect(fees([...many(151, CITY), ...many(40, REST)])).toEqual([5_500, 9_000]);
  });
  it("counts returned parcels, which are charged too", () => {
    expect(fees([...many(150, CITY), ...many(1, { ...CITY, status: "RETURNED" })])).toEqual([5_500]);
  });
  it("does not count open or cancelled orders", () => {
    expect(fees([...many(150, CITY), ...many(9, { ...CITY, status: "REFUSED" }), ...many(9, { ...CITY, status: "CANCELLED" })])).toEqual([6_000]);
  });
  it("counts each calendar month in Moldova time", () => {
    const nov = new Date("2026-11-30T21:59:00Z"), dec = new Date("2026-11-30T22:00:00Z");
    expect(fees([...many(150, { ...CITY, closedAt: nov }), ...many(1, { ...CITY, closedAt: dec })])).toEqual([6_000]);
    const priced = applyVolume([...many(151, { ...CITY, closedAt: nov }), ...many(1, { ...CITY, closedAt: dec })]);
    expect([priced[0]!.deliveryFee, priced[151]!.deliveryFee]).toEqual([5_500, 6_000]);
  });
  it("counts each client apart", () => {
    const orders = [...many(100, CITY).map((o) => ({ ...o, clientId: "a" })), ...many(51, CITY).map((o) => ({ ...o, clientId: "b" }))];
    expect(new Set(applyVolume(orders, (o) => o.clientId).map((o) => o.deliveryFee))).toEqual(new Set([6_000]));
  });
  it("lowers the fees taken from the balance, and the invoice", () => {
    const month = [new Date("2026-11-30T22:00:00Z"), new Date("2026-12-31T22:00:00Z")] as const;
    const deduct = summarize(clientLedger(many(151, CITY), []), ...month);
    expect(deduct).toMatchObject({ deliveryFees: 151 * 5_500, closing: -151 * 5_500, volumeOrders: 151, discount: 151 * 500 });
    const invoice = summarize(clientLedger([...many(151, { ...CITY, feeMode: "INVOICE" }), ...many(2, { ...REST, feeMode: "INVOICE" })], []), ...month);
    expect(invoice).toMatchObject({ invoice: 151 * 5_500 + 2 * 9_000, closing: 0, volumeOrders: 151, discount: 151 * 500 });
    expect(summarize(clientLedger(many(150, CITY), []), ...month)).toMatchObject({ volumeOrders: 150, discount: 0 });
  });
});

describe("percent", () => {
  it("reads a percentage typed either way", () => {
    expect(parsePercent("1")).toBe(100);
    expect(parsePercent("0,5")).toBe(50);
    expect(parsePercent("1.25 %")).toBe(125);
    expect(parsePercent("0")).toBe(0);
  });
  it("refuses what is not a percentage", () => {
    for (const v of ["", "abc", "-1", "101", "1.234"]) expect(parsePercent(v)).toBeNull();
  });
  it("writes it back", () => {
    expect(formatPercent(100)).toBe("1");
    expect(formatPercent(125)).toBe("1.25");
  });
});
