import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { CASH_METHODS } from "./courier";
import { ActionError, run } from "./shipments";

type Tx = Prisma.TransactionClient;

/** Cash on a courier, bani: collected from recipients, minus what they gave to clients, not yet handed to the office. */
export type CashHeld = { amount: number; payments: number; reimbursed: number };

/** Cash held, per courier. Couriers with nothing open are left out. */
export async function cashHeld(courierId?: string, tx: Tx = db): Promise<Map<string, CashHeld>> {
  const who = courierId ?? { not: null };
  const [payments, payouts] = await Promise.all([
    tx.codPayment.groupBy({ by: ["courierId"], where: { courierId: who, handoverId: null, method: { in: [...CASH_METHODS] } }, _sum: { amount: true }, _count: true }),
    tx.clientPayout.groupBy({ by: ["courierId"], where: { courierId: who, handoverId: null, fromCash: { not: 0 } }, _sum: { fromCash: true } }),
  ]);
  const out = new Map<string, CashHeld>();
  for (const p of payments) out.set(p.courierId!, { amount: p._sum.amount ?? 0, payments: p._count, reimbursed: 0 });
  for (const p of payouts) {
    const held = out.get(p.courierId!) ?? { amount: 0, payments: 0, reimbursed: 0 };
    const paid = p._sum.fromCash ?? 0;
    out.set(p.courierId!, { ...held, amount: held.amount - paid, reimbursed: paid });
  }
  return out;
}

/** Makes money changes for one courier wait for each other, so cash is never counted twice. */
export async function lockCourier(tx: Tx, courierId: string) {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${courierId} FOR NO KEY UPDATE`;
}

/** The office received all the cash a courier is holding. `expected` is the amount the office saw. Returns an error key or null. */
export function receiveCash(i: { courierId: string; receivedById: string; expected: number; note?: string | null }): Promise<string | null> {
  return run(async (tx) => {
    await lockCourier(tx, i.courierId);
    const [payments, payouts] = await Promise.all([
      tx.codPayment.findMany({ where: { courierId: i.courierId, handoverId: null, method: { in: [...CASH_METHODS] } }, select: { id: true, amount: true } }),
      tx.clientPayout.findMany({ where: { courierId: i.courierId, handoverId: null, fromCash: { not: 0 } }, select: { id: true, fromCash: true } }),
    ]);
    if (payments.length === 0 && payouts.length === 0) throw new ActionError("nothingToHandOver");
    const amount = payments.reduce((a, p) => a + p.amount, 0) - payouts.reduce((a, p) => a + p.fromCash, 0);
    // Guards against confirming while the courier recorded something new after the page loaded.
    if (i.expected !== amount) throw new ActionError("handoverChanged");
    const h = await tx.cashHandover.create({ data: { courierId: i.courierId, receivedById: i.receivedById, amount, note: i.note || null } });
    await tx.codPayment.updateMany({ where: { id: { in: payments.map((p) => p.id) } }, data: { handoverId: h.id } });
    await tx.clientPayout.updateMany({ where: { id: { in: payouts.map((p) => p.id) } }, data: { handoverId: h.id } });
  });
}
