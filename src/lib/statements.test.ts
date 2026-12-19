import { describe, expect, it } from "vitest";
import { clientLedger, summarize, type EntryRow, type OrderRow, type PayoutRow } from "./accounts";
import { bookMonth, monthOver, firstOpenMonth, statementNumber } from "./statements";
import { monthBounds } from "./dates";
import { VOLUME_ORDERS } from "./pricing";

const order = (o: Partial<OrderRow> = {}): OrderRow => ({
  id: "o1", trackingNo: "CN-261101-0001", recipientName: "Ana", status: "DELIVERED", closedAt: new Date("2026-11-10T10:00:00Z"),
  codPaid: 100_000, deliveryFee: 7_000, volumeFee: null, feeMode: "DEDUCT_FROM_COD", codFeeBps: 100, ...o,
});
const payout = (p: Partial<PayoutRow> = {}): PayoutRow => ({ id: "p1", amount: 50_000, createdAt: new Date("2026-11-12T10:00:00Z"), ...p });
const entry = (e: Partial<EntryRow> = {}): EntryRow => ({ id: "e1", kind: "RECEIPT", amount: 20_000, createdAt: new Date("2026-12-03T10:00:00Z"), ...e });

const nov = monthBounds("2026-11");
const dec = monthBounds("2026-12");
/** November closed with these orders, as the office saw them then. */
const closeNovember = (orders: OrderRow[]) => ({ until: nov.end, booked: bookMonth(clientLedger(orders, []), nov.start, nov.end).items });

describe("money the office writes in a client's account", () => {
  it("raises what we owe for a payment received from the client and for a compensation", () => {
    const lines = clientLedger([order({ codPaid: 0 })], [], [entry(), entry({ id: "e2", kind: "COMPENSATION", amount: 30_000 })]);
    expect(lines.map((l) => [l.kind, l.change])).toEqual([["order", -7_000], ["entry", 20_000], ["entry", 30_000]]);
    expect(lines.at(-1)!.balance).toBe(43_000);
  });
  it("sums them apart in the month", () => {
    const s = summarize(clientLedger([], [], [entry(), entry({ id: "e2", kind: "COMPENSATION", amount: 30_000 }), entry({ id: "e3", amount: -20_000 })]), dec.start, dec.end);
    expect(s).toMatchObject({ receipts: 0, compensations: 30_000, closing: 30_000 });
  });
});

describe("a closed month", () => {
  it("keeps the amounts it closed with", () => {
    const closed = closeNovember([order()]);
    const lines = clientLedger([order()], [], [], closed);
    expect(lines.map((l) => [l.kind, l.change])).toEqual([["order", 92_000]]);
  });
  it("shows a later change as a correction at the start of the open months", () => {
    const closed = closeNovember([order()]);
    const lines = clientLedger([order({ codPaid: 80_000 })], [], [], closed);
    expect(lines.map((l) => [l.kind, l.at.toISOString(), l.change])).toEqual([
      ["order", "2026-11-10T10:00:00.000Z", 92_000],
      ["fix", nov.end.toISOString(), -19_800],
    ]);
    expect(lines.at(-1)!.balance).toBe(72_200);
  });
  it("takes back an order that is no longer delivered", () => {
    const closed = closeNovember([order()]);
    const lines = clientLedger([], [], [], closed);
    expect(lines.map((l) => [l.kind, l.change])).toEqual([["order", 92_000], ["fix", -92_000]]);
    expect(lines.at(-1)!.balance).toBe(0);
  });
  it("takes back and charges again an order delivered once more after the month closed", () => {
    const closed = closeNovember([order()]);
    const again = order({ closedAt: new Date("2026-12-05T10:00:00Z") });
    expect(clientLedger([again], [], [], closed).map((l) => [l.kind, l.change])).toEqual([["order", 92_000], ["fix", -92_000], ["order", 92_000]]);
  });
  it("brings an order dated in a closed month into the open months", () => {
    const closed = closeNovember([]);
    expect(clientLedger([order()], [], [], closed).map((l) => [l.kind, l.at.toISOString(), l.change])).toEqual([["fix", nov.end.toISOString(), 92_000]]);
  });
  it("keeps the volume price of its other orders when one of them is undone", () => {
    const many = Array.from({ length: VOLUME_ORDERS }, (_, i) => order({ id: `o${i}`, codPaid: 0, deliveryFee: 7_000, volumeFee: 5_000 }));
    const closed = closeNovember(many);
    const lines = clientLedger(many.slice(1), [], [], closed);
    expect(lines.filter((l) => l.kind === "fix").map((l) => l.change)).toEqual([5_000]);
  });
  it("charges the new fee when the order's own fee was changed", () => {
    const closed = closeNovember([order({ volumeFee: 5_000 })]);
    expect(clientLedger([order({ deliveryFee: 6_000, volumeFee: 5_000 })], [], [], closed).filter((l) => l.kind === "fix").map((l) => l.change)).toEqual([1_000]);
  });
  it("counts a correction once, after the month it fell in closed too", () => {
    const novClosed = closeNovember([order()]);
    const decLedger = clientLedger([order({ codPaid: 80_000 })], [], [], novClosed);
    const both = { until: dec.end, booked: [...novClosed.booked, ...bookMonth(decLedger, dec.start, dec.end).items] };
    const lines = clientLedger([order({ codPaid: 80_000 })], [], [], both);
    expect(lines.map((l) => [l.kind, l.change])).toEqual([["order", 92_000], ["fix", -19_800]]);
  });
  it("adds corrections to the month's invoice", () => {
    const inv = order({ feeMode: "INVOICE" });
    const closed = closeNovember([inv]);
    const ledger = clientLedger([], [], [], closed);
    expect(summarize(ledger, dec.start, dec.end)).toMatchObject({ corrections: -100_000, invoice: -8_000 });
  });
});

describe("booking a month", () => {
  it("sums the month for its statement", () => {
    const ledger = clientLedger([order(), order({ id: "o2", status: "RETURNED", codPaid: 0 })], [payout()], [entry({ createdAt: new Date("2026-11-20T10:00:00Z") })]);
    const { items, summary } = bookMonth(ledger, nov.start, nov.end);
    expect(items.map((i) => [i.id, i.change])).toEqual([["o1", 92_000], ["o2", -7_000]]);
    expect(summary).toMatchObject({ opening: 0, orders: 2, collected: 100_000, reimbursed: 50_000, receipts: 20_000, closing: 55_000, invoice: 0 });
  });
});

describe("closing months in order", () => {
  it("starts with the first month that has activity, then goes month by month", () => {
    expect(firstOpenMonth(null, "2026-09")).toBe("2026-09");
    expect(firstOpenMonth("2026-10", "2026-09")).toBe("2026-11");
    expect(firstOpenMonth(null, null)).toBeNull();
  });
  it("closes only a month that is over", () => {
    expect(monthOver("2026-11", "2026-12-01")).toBe(true);
    expect(monthOver("2026-12", "2026-12-31")).toBe(false);
  });
  it("numbers statements per year", () => {
    expect(statementNumber({ year: 2026, seq: 7 })).toBe("2026/0007");
  });
});
