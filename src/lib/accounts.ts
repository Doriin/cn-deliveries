import type { EntryKind, FeeMode, PaymentMethod, ShipmentStatus } from "@prisma/client";
import { todayMD } from "./dates";
import { VOLUME_ORDERS } from "./pricing";

/**
 * Client accounts: what CN Deliveries owes each client. Pure rules, amounts in bani.
 * An order enters the account when it closes: delivered, or returned to the sender.
 */

export type OrderRow = {
  id: string;
  trackingNo: string;
  recipientName: string;
  status: ShipmentStatus;
  /** When it was delivered or returned. */
  closedAt: Date;
  /** COD collected from the recipient. */
  codPaid: number;
  /** Part of `codPaid` paid by card or transfer that the office has not yet seen arrive in the bank. */
  codPending?: number;
  deliveryFee: number;
  /** Fee if the client reaches VOLUME_ORDERS that month. Null: the order's zone doesn't count. */
  volumeFee: number | null;
  feeMode: FeeMode;
  /** Percentage kept from the collected COD, in basis points (100 = 1%). */
  codFeeBps: number;
};

/** Money paid to the client. A cancelled reimbursement is a second row with the opposite amount. */
export type PayoutRow = { id: string; amount: number; createdAt: Date };

/**
 * Money the office writes in the account: a payment received from the client for what they owe there (RECEIPT, see
 * `checkReceipt`) or a compensation for a lost parcel (COMPENSATION). Both raise what we owe the client. A cancelled one is a second row with the opposite amount.
 */
export type EntryRow = { id: string; kind: EntryKind; amount: number; createdAt: Date };

/** An order as a closed month booked it (see `src/lib/statements.ts`). */
export type BookedItem = {
  id: string;
  /** A correction booked in that month, for an order of an earlier one. */
  fix?: true;
  at: string;
  order: Omit<OrderRow, "closedAt" | "codPending"> & { closedAt: string };
  change: number;
  invoice: number;
  effect?: OrderEffect;
};

/** Months closed so far: everything before `until`, and what they booked. */
export type Closed = { until: Date; booked: BookedItem[] };

export type OrderEffect = { collected: number; deliveryFee: number; commission: number; balance: number; invoice: number };

/** Orders that count in a client's account. */
export const ACCOUNT_STATUSES: ShipmentStatus[] = ["DELIVERED", "RETURNED"];

/** When an order entered its client's account: the day it was delivered or came back. `returnedAt` is its RETURNED step. */
export function closedAt(o: { status: ShipmentStatus; deliveredAt: Date | null; returnedAt: Date | null | undefined }): Date | null {
  return (o.status === "RETURNED" ? o.returnedAt : o.deliveredAt) ?? null;
}

/**
 * Orders with the fee really charged: a client's month with VOLUME_ORDERS or more closed orders, counted over all the zones
 * that have a volume price, charges that price on every one of them. `clientOf` tells clients apart when there are several.
 */
export function applyVolume<O extends { status: ShipmentStatus; closedAt: Date | null; deliveryFee: number; volumeFee: number | null }>(orders: O[], clientOf: (o: O) => string = () => ""): O[] {
  const keys = orders.map((o) => (o.closedAt && o.volumeFee !== null && ACCOUNT_STATUSES.includes(o.status) ? `${todayMD(o.closedAt).slice(0, 7)} ${clientOf(o)}` : null));
  const count = new Map<string, number>();
  for (const k of keys) if (k) count.set(k, (count.get(k) ?? 0) + 1);
  return orders.map((o, i) => (keys[i] && count.get(keys[i])! >= VOLUME_ORDERS ? { ...o, deliveryFee: o.volumeFee! } : o));
}

/** What CN Deliveries charges for an order, or null while it is open or if it was cancelled. */
export function orderFees(o: Pick<OrderRow, "status" | "codPaid" | "deliveryFee" | "codFeeBps">): { collected: number; commission: number; total: number } | null {
  if (!ACCOUNT_STATUSES.includes(o.status)) return null;
  // A returned parcel costs the same delivery fee, but nothing was charged to its recipient: no COD, no percentage.
  const collected = o.status === "DELIVERED" ? o.codPaid : 0;
  const commission = Math.round((collected * o.codFeeBps) / 10_000);
  return { collected, commission, total: o.deliveryFee + commission };
}

/** What an order does to its client's account, or null while it is open or if it was cancelled. */
export function orderEffect(o: Pick<OrderRow, "status" | "codPaid" | "deliveryFee" | "feeMode" | "codFeeBps">): OrderEffect | null {
  const fees = orderFees(o);
  if (!fees) return null;
  const { collected, commission, total } = fees;
  const deduct = o.feeMode === "DEDUCT_FROM_COD";
  return { collected, deliveryFee: o.deliveryFee, commission, balance: deduct ? collected - total : collected, invoice: deduct ? 0 : total };
}

/** The courier pays from the cash they collected; whatever is missing comes from the office. */
export function splitPayout(amount: number, cashHeld: number): { fromCash: number; fromOffice: number } {
  const fromCash = Math.min(amount, Math.max(0, cashHeld));
  return { fromCash, fromOffice: amount - fromCash };
}

/** Card and transfer payments count for the client only once the office has seen the money arrive in the bank. */
export const BANK_METHODS: PaymentMethod[] = ["CARD", "TRANSFER"];
export const needsBankCheck = (method: PaymentMethod): boolean => BANK_METHODS.includes(method);

/** COD of delivered orders paid by card or transfer and not yet confirmed by the office, bani. */
export function awaitingBank(orders: Pick<OrderRow, "status" | "codPending">[]): number {
  return orders.reduce((sum, o) => sum + (o.status === "DELIVERED" ? (o.codPending ?? 0) : 0), 0);
}

/** What may be paid to a client now: the balance, less the money still waiting for the bank. Never below zero. */
export const payableNow = (balance: number, pending: number): number => Math.max(0, balance - pending);

/** Whether a reimbursement may be recorded. `expected` is the payable amount the person saw. Returns an error key or null. */
export function checkPayout(i: { amount: number; payable: number; expected: number }): string | null {
  if (i.amount <= 0) return "invalidAmount";
  if (i.payable !== i.expected) return "balanceChanged";
  if (i.amount > i.payable) return "payoutTooBig";
  return null;
}

/**
 * Whether money received from a client may go into their balance: only what they owe there. More than that would become money
 * we owe them, which drivers are then asked to hand over. An invoice is outside the balance: it is paid on its statement
 * (`setStatementPaid`). Returns an error key or null.
 */
export function checkReceipt(i: { amount: number; balance: number }): string | null {
  if (i.amount <= 0) return "invalidAmount";
  return i.amount > Math.max(0, -i.balance) ? "receiptTooBig" : null;
}

export type LedgerLine<P extends PayoutRow = PayoutRow, E extends EntryRow = EntryRow> = { id: string; at: Date; change: number; balance: number } & (
  | { kind: "order"; order: OrderRow; effect: OrderEffect }
  /** A change to an order of a closed month, counted in the open months. */
  | { kind: "fix"; order: OrderRow; invoice: number }
  | { kind: "payout"; payout: P }
  | { kind: "entry"; entry: E }
);

const thaw = (o: BookedItem["order"]): OrderRow => ({ ...o, closedAt: new Date(o.closedAt) });

/**
 * Every movement of one client's account in date order, with the balance after each. Closed months show what they booked;
 * whatever changed since is one correction per order at the start of the open months.
 */
export function clientLedger<P extends PayoutRow, E extends EntryRow = EntryRow>(orders: OrderRow[], payouts: P[], entries: E[] = [], closed?: Closed | null): LedgerLine<P, E>[] {
  const lines: LedgerLine<P, E>[] = [];
  const until = closed?.until ?? null;
  const inClosed = (o: OrderRow) => until !== null && o.closedAt < until;
  const open = orders.filter((o) => !inClosed(o));
  const charged = applyVolume(open);
  for (const [i, order] of open.entries()) {
    // `order` keeps its normal fee; `effect` has the one charged.
    const effect = orderEffect(charged[i]!);
    if (effect) lines.push({ kind: "order", id: order.id, at: order.closedAt, change: effect.balance, balance: 0, order, effect });
  }
  if (closed) {
    for (const b of closed.booked) {
      const at = new Date(b.at);
      const order = thaw(b.order);
      if (b.fix) lines.push({ kind: "fix", id: `fix:${b.id}:${b.at}`, at, change: b.change, balance: 0, order, invoice: b.invoice });
      else lines.push({ kind: "order", id: `${b.id}:${b.at}`, at, change: b.change, balance: 0, order, effect: b.effect! });
    }
    const live = new Map(orders.filter(inClosed).map((o) => [o.id, o]));
    const booked = Map.groupBy(closed.booked, (b) => b.id);
    for (const id of new Set([...booked.keys(), ...live.keys()])) {
      const items = booked.get(id) ?? [];
      const first = items.find((b) => !b.fix);
      const now = live.get(id);
      // The fee it was charged stays, volume price included, unless the order's own fee changed.
      const fee = now && first && first.order.deliveryFee === now.deliveryFee ? first.effect!.deliveryFee : now?.deliveryFee;
      const effect = now ? orderEffect({ ...now, deliveryFee: fee! }) : null;
      const change = (effect?.balance ?? 0) - items.reduce((a, b) => a + b.change, 0);
      const invoice = (effect?.invoice ?? 0) - items.reduce((a, b) => a + b.invoice, 0);
      if (change === 0 && invoice === 0) continue;
      const order = now ?? thaw(items.at(-1)!.order);
      lines.push({ kind: "fix", id: `fix:${id}:${until!.toISOString()}`, at: until!, change, balance: 0, order, invoice });
    }
  }
  for (const payout of payouts) lines.push({ kind: "payout", id: payout.id, at: payout.createdAt, change: -payout.amount, balance: 0, payout });
  for (const entry of entries) lines.push({ kind: "entry", id: entry.id, at: entry.createdAt, change: entry.amount, balance: 0, entry });
  lines.sort((a, b) => a.at.getTime() - b.at.getTime());
  let balance = 0;
  for (const l of lines) l.balance = balance += l.change;
  return lines;
}

/** One period of an account, [start, end). */
export function summarize<L extends LedgerLine<PayoutRow, EntryRow>>(ledger: L[], start: Date, end: Date) {
  const before = ledger.filter((l) => l.at < start);
  const lines = ledger.filter((l) => l.at >= start && l.at < end);
  const opening = before.at(-1)?.balance ?? 0;
  const sum = { orders: 0, collected: 0, deliveryFees: 0, commission: 0, reimbursed: 0, invoice: 0, invoiceOrders: 0, volumeOrders: 0, discount: 0, receipts: 0, compensations: 0, corrections: 0 };
  for (const l of lines) {
    if (l.kind === "payout") {
      sum.reimbursed += l.payout.amount;
      continue;
    }
    if (l.kind === "entry") {
      if (l.entry.kind === "RECEIPT") sum.receipts += l.entry.amount;
      else sum.compensations += l.entry.amount;
      continue;
    }
    if (l.kind === "fix") {
      sum.corrections += l.change;
      sum.invoice += l.invoice;
      continue;
    }
    sum.orders += 1;
    sum.collected += l.effect.collected;
    sum.deliveryFees += l.effect.deliveryFee;
    sum.commission += l.effect.commission;
    sum.discount += l.order.deliveryFee - l.effect.deliveryFee;
    if (l.order.volumeFee !== null) sum.volumeOrders += 1;
    sum.invoice += l.effect.invoice;
    if (l.effect.invoice > 0) sum.invoiceOrders += 1;
  }
  return { ...sum, lines, opening, closing: lines.at(-1)?.balance ?? opening };
}

/** "1", "0,5", "1.25 %" → basis points. Null when it is not a percentage between 0 and 100. */
export function parsePercent(input: string | null | undefined): number | null {
  const s = (input ?? "").replace(/[\s%]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const bps = Math.round(parseFloat(s) * 100);
  return bps <= 10_000 ? bps : null;
}

export const formatPercent = (bps: number): string => String(bps / 100);
