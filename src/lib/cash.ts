import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { CASH_METHODS } from "./courier";
import { lockCourier } from "./locks";
import { ActionError, run } from "./shipments";
import { countProblem, shortage } from "./handover";

export { lockCourier };

type Tx = Prisma.TransactionClient;

/**
 * Cash on a courier, bani: collected from recipients, minus what they gave to clients, not yet handed to the office, plus
 * what was missing when they last handed in (`short`).
 */
export type CashHeld = { amount: number; payments: number; reimbursed: number; short: number };

/** Handovers that came in short and were not made up yet. */
const openShortages = (courierId: string | undefined, tx: Tx) =>
  tx.cashHandover.findMany({ where: { courierId, settledInId: null, amount: { lt: tx.cashHandover.fields.expected } }, select: { id: true, courierId: true, amount: true, expected: true } });

/** Cash held, per courier. Couriers with nothing open are left out. */
export async function cashHeld(courierId?: string, tx: Tx = db): Promise<Map<string, CashHeld>> {
  const who = courierId ?? { not: null };
  const [payments, payouts, short] = await Promise.all([
    tx.codPayment.groupBy({ by: ["courierId"], where: { courierId: who, handoverId: null, method: { in: [...CASH_METHODS] } }, _sum: { amount: true }, _count: true }),
    tx.clientPayout.groupBy({ by: ["courierId"], where: { courierId: who, handoverId: null, fromCash: { not: 0 } }, _sum: { fromCash: true } }),
    openShortages(courierId, tx),
  ]);
  const out = new Map<string, CashHeld>();
  const get = (id: string) => out.get(id) ?? { amount: 0, payments: 0, reimbursed: 0, short: 0 };
  for (const p of payments) out.set(p.courierId!, { ...get(p.courierId!), amount: p._sum.amount ?? 0, payments: p._count });
  for (const p of payouts) {
    const held = get(p.courierId!);
    const paid = p._sum.fromCash ?? 0;
    out.set(p.courierId!, { ...held, amount: held.amount - paid, reimbursed: paid });
  }
  for (const h of short) {
    const held = get(h.courierId);
    out.set(h.courierId, { ...held, amount: held.amount + shortage(h), short: held.short + shortage(h) });
  }
  return out;
}

/**
 * The office counted the cash a courier handed in. `expected` is the amount the office saw, `counted` what it found; a
 * difference needs a note, and a shortage stays with the courier. Returns an error key or null.
 */
export function receiveCash(i: { courierId: string; receivedById: string; expected: number; counted?: number | null; note?: string | null }): Promise<string | null> {
  return run(async (tx) => {
    await lockCourier(tx, i.courierId);
    const [payments, payouts, short] = await Promise.all([
      tx.codPayment.findMany({ where: { courierId: i.courierId, handoverId: null, method: { in: [...CASH_METHODS] } }, select: { id: true, amount: true } }),
      tx.clientPayout.findMany({ where: { courierId: i.courierId, handoverId: null, fromCash: { not: 0 } }, select: { id: true, fromCash: true } }),
      openShortages(i.courierId, tx),
    ]);
    if (payments.length === 0 && payouts.length === 0 && short.length === 0) throw new ActionError("nothingToHandOver");
    const expected = payments.reduce((a, p) => a + p.amount, 0) - payouts.reduce((a, p) => a + p.fromCash, 0) + short.reduce((a, h) => a + shortage(h), 0);
    // Guards against confirming while the courier recorded something new after the page loaded.
    if (i.expected !== expected) throw new ActionError("handoverChanged");
    const counted = i.counted === undefined ? expected : i.counted;
    const problem = countProblem({ counted, expected, note: i.note ?? null });
    if (problem) throw new ActionError(problem);
    const h = await tx.cashHandover.create({ data: { courierId: i.courierId, receivedById: i.receivedById, amount: counted!, expected, note: i.note || null } });
    await tx.codPayment.updateMany({ where: { id: { in: payments.map((p) => p.id) } }, data: { handoverId: h.id } });
    await tx.clientPayout.updateMany({ where: { id: { in: payouts.map((p) => p.id) } }, data: { handoverId: h.id } });
    await tx.cashHandover.updateMany({ where: { id: { in: short.map((s) => s.id) } }, data: { settledInId: h.id } });
  });
}
