import type { PaymentMethod, ShipmentStatus } from "@prisma/client";

/** Rules for fixing what was entered by mistake: payments, order details and the last status step. */

export type PaymentValues = { amount: number; method: PaymentMethod; receiptNo: string | null };

/**
 * Whether a recorded payment may change to `next` (null = deleted). Returns an error key (under `errors.`) or null.
 * Cash the office already received, and a card or transfer payment it confirmed with the bank, keep their amount and method;
 * a delivered order keeps enough COD to cover it, and a payment is never raised above the COD.
 */
export function checkPaymentChange(i: {
  current: PaymentValues;
  next: PaymentValues | null;
  handedOver: boolean;
  /** A card or transfer payment the office saw arrive in the bank. */
  confirmed?: boolean;
  status: ShipmentStatus;
  /** bani */
  codAmount: number;
  /** bani paid by the order's other payments */
  paidOthers: number;
}): string | null {
  const { current, next } = i;
  if (next) {
    if (next.amount <= 0) return "invalidAmount";
    if (next.method === "CASH_RECEIPT" && !next.receiptNo) return "receiptRequired";
  }
  const changed = !next || next.amount !== current.amount || next.method !== current.method;
  if (i.handedOver && changed) return "handedOver";
  if (i.confirmed && changed) return "bankConfirmed";
  if (next && next.amount > current.amount && i.paidOthers + next.amount > i.codAmount) return "paymentOverCod";
  if (i.status === "DELIVERED" && i.paidOthers + (next?.amount ?? 0) < i.codAmount) return "deliveredNeedsCod";
  return null;
}

type CodPaymentRow = { id: string; amount: number; handoverId: string | null; confirmedAt: Date | null };

/**
 * A corrected COD against the money already collected, bani. On a delivered order the two stay equal, so its payment changes
 * with it (`payment.amount` 0 = deleted), unless that money already reached the office or the bank. Before delivery the
 * payments stay, and the COD cannot go below them. `error` is an error key (under `errors.`).
 */
export function checkCodChange(i: { status: ShipmentStatus; before: number; after: number; payments: CodPaymentRow[] }): { error: string | null; payment: { id: string; amount: number } | null } {
  const paid = i.payments.reduce((a, p) => a + p.amount, 0);
  const refuse = (error: string) => ({ error, payment: null });
  const keep = { error: null, payment: null };
  if (i.after === i.before || i.after === paid) return keep;
  if (i.status !== "DELIVERED") return i.after < paid && i.after < i.before ? refuse("codBelowPaid") : keep;
  const [payment, ...more] = i.payments;
  if (!payment) return refuse("deliveredNeedsCod");
  if (more.length > 0) return refuse("codSeveralPayments");
  if (payment.handoverId || payment.confirmedAt) return refuse("codSettled");
  return { error: null, payment: { id: payment.id, amount: i.after } };
}

const norm = (v: unknown): string | number | null => {
  if (v === undefined || v === null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return v as string | number;
};

/** The fields that differ between two versions of an order, as { field: [before, after] }. */
export function diffDetails(before: Record<string, unknown>, after: Record<string, unknown>, fields: readonly string[]): Record<string, [string | number | null, string | number | null]> {
  const out: Record<string, [string | number | null, string | number | null]> = {};
  for (const f of fields) {
    const a = norm(before[f]);
    const b = norm(after[f]);
    if (a !== b) out[f] = [a, b];
  }
  return out;
}

/** Order fields that are written into the history when they change. */
export const DETAIL_FIELDS = [
  "clientId", "senderName", "senderPhone", "senderAddress", "recipientName", "recipientPhone", "backupPhone", "recipientAddress", "recipientLocality",
  "zoneId", "weightGrams", "pieces", "type", "contents", "codAmount", "deliveryFee", "feeMode", "desiredDate", "notes", "courierId",
] as const;

/**
 * Whether an edited order keeps the fee it was charged: the stored fee stays unless the client, zone or weight changed or a
 * different fee was typed, so later price changes leave old orders alone.
 */
export function keepsFees(
  current: { clientId: string; zoneId: string | null; weightGrams: number; deliveryFee: number; feeOverridden: boolean },
  next: { clientId: string; zoneId: string | null; weightGrams: number; feeOverride: number | null },
): boolean {
  if (current.clientId !== next.clientId || (current.zoneId ?? null) !== (next.zoneId ?? null) || current.weightGrams !== next.weightGrams) return false;
  return next.feeOverride === null ? !current.feeOverridden : current.feeOverridden && next.feeOverride === current.deliveryFee;
}

/** How long after a payment the delivery it was taken with is recorded. */
const WITH_DELIVERY_MS = 2 * 60_000;

/**
 * The payments taken together with a delivery step: recorded by the same person within two minutes of it. Cash the office
 * already received, and card or transfer money it confirmed with the bank, is left alone.
 */
export function deliveryPayments<P extends { recordedById: string | null; collectedAt: Date; handoverId: string | null; confirmedAt?: Date | null }>(
  event: { userId: string | null; createdAt: Date },
  payments: P[],
): P[] {
  if (!event.userId) return [];
  return payments.filter((p) => !p.handoverId && !p.confirmedAt && p.recordedById === event.userId && Math.abs(p.collectedAt.getTime() - event.createdAt.getTime()) <= WITH_DELIVERY_MS);
}

type UndoEvent = { id: string; toStatus: ShipmentStatus; reason: string | null; createdAt: Date; undoneAt: Date | null };

/**
 * The step that "undo" removes: the latest step still in force, as long as it is not the order's first and it matches
 * the order's status. The order goes back to the step before it, with that step's reason.
 */
export function undoTarget<E extends UndoEvent>(events: E[], status: ShipmentStatus): { event: E; back: ShipmentStatus; reason: string | null } | null {
  const active = events.filter((e) => !e.undoneAt).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  if (active.length < 2) return null;
  const last = active[active.length - 1]!;
  if (last.toStatus !== status) return null;
  const prev = active[active.length - 2]!;
  return { event: last, back: prev.toStatus, reason: prev.reason };
}

/** Steps a driver can take back themselves, right after tapping the wrong reason. */
export const COURIER_UNDO: ShipmentStatus[] = ["FAILED_ATTEMPT", "REFUSED"];
export const COURIER_UNDO_MS = 2 * 60_000;
/** Kept as the undo reason when the driver took their own step back; the office reads it in its own language. */
export const COURIER_UNDO_REASON = "@courier";
/** The undo reason of steps that gave way to what a driver had done without signal. */
export const LATE_UNDO_REASON = "@late";

/** The driver may take back their own failed or refused delivery within two minutes. */
export function courierCanUndo(e: { toStatus: ShipmentStatus; userId: string | null; createdAt: Date }, courierId: string, now: Date): boolean {
  return e.userId === courierId && COURIER_UNDO.includes(e.toStatus) && now.getTime() - e.createdAt.getTime() <= COURIER_UNDO_MS;
}
