import type { PayoutMethod, Prisma, ShipmentStatus } from "@prisma/client";
import { db } from "./db";
import { ACCOUNT_STATUSES, applyVolume, checkPayout, clientLedger, closedAt, splitPayout } from "./accounts";
import { cashHeld, lockCourier } from "./cash";
import { ActionError, run } from "./shipments";

type Tx = Prisma.TransactionClient;

/** Clients with every movement of their account and the balance owed to them now (negative: the client owes us). */
export async function loadAccounts(where?: Prisma.ClientWhereInput, tx: Tx = db) {
  const clients = await tx.client.findMany({
    where,
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, contactName: true, phone: true, address: true, feeMode: true, codFeeBps: true, active: true,
      shipments: {
        where: { status: { in: ACCOUNT_STATUSES } },
        select: {
          id: true, trackingNo: true, recipientName: true, status: true, deliveredAt: true, updatedAt: true, deliveryFee: true, volumeFee: true, feeMode: true, codFeeBps: true,
          codPayments: { select: { amount: true } },
          events: { where: { toStatus: "RETURNED", undoneAt: null }, select: { createdAt: true }, orderBy: { createdAt: "desc" } },
        },
      },
      payouts: {
        select: {
          id: true, amount: true, method: true, fromCash: true, note: true, createdAt: true, reversalOfId: true,
          courier: { select: { name: true } }, recordedBy: { select: { name: true } }, reversal: { select: { id: true } },
        },
      },
    },
  });
  return clients.map(({ shipments, payouts, ...client }) => {
    const orders = shipments.map(({ codPayments, events, deliveredAt, updatedAt, ...s }) => ({
      ...s,
      codPaid: codPayments.reduce((a, p) => a + p.amount, 0),
      closedAt: closedAt({ status: s.status, deliveredAt, returnedAt: events[0]?.createdAt }) ?? updatedAt,
    }));
    const ledger = clientLedger(orders, payouts);
    return { client, ledger, balance: ledger.at(-1)?.balance ?? 0 };
  });
}

export type ClientAccount = Awaited<ReturnType<typeof loadAccounts>>[number];

/** Whether an order's fee can depend on its client's monthly volume. */
const countsForVolume = (o: { status: ShipmentStatus; volumeFee: number | null }) => o.volumeFee !== null && ACCOUNT_STATUSES.includes(o.status);

/** The delivery fee charged for each of these orders: the volume price once their client's month reaches it. By order id. */
export async function chargedFees(orders: { id: string; clientId: string; status: ShipmentStatus; deliveryFee: number; volumeFee: number | null }[]): Promise<Map<string, number>> {
  const fees = new Map(orders.map((o) => [o.id, o.deliveryFee]));
  const clientIds = [...new Set(orders.filter(countsForVolume).map((o) => o.clientId))];
  if (clientIds.length === 0) return fees;
  // All the orders of these clients, because the price depends on how many there were in the month.
  const rows = await db.shipment.findMany({
    where: { clientId: { in: clientIds }, status: { in: ACCOUNT_STATUSES }, volumeFee: { not: null } },
    select: {
      id: true, clientId: true, status: true, deliveryFee: true, volumeFee: true, deliveredAt: true, updatedAt: true,
      events: { where: { toStatus: "RETURNED", undoneAt: null }, select: { createdAt: true }, orderBy: { createdAt: "desc" } },
    },
  });
  const closed = rows.map((s) => ({ ...s, closedAt: closedAt({ status: s.status, deliveredAt: s.deliveredAt, returnedAt: s.events[0]?.createdAt }) ?? s.updatedAt }));
  for (const o of applyVolume(closed, (x) => x.clientId)) if (fees.has(o.id)) fees.set(o.id, o.deliveryFee);
  return fees;
}

/** Makes reimbursements of one client wait for each other, so a balance is never paid twice. */
async function lockClient(tx: Tx, clientId: string) {
  const rows = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Client" WHERE id = ${clientId} FOR NO KEY UPDATE`;
  if (rows.length === 0) throw new ActionError("notFound");
}

/**
 * Records money given to a client. With a `courierId` it comes out of the cash that courier collected, and the missing part
 * from the office. `expected` is the balance the person saw. Returns an error key or null.
 */
export function recordPayout(p: { clientId: string; amount: number; expected: number; method: PayoutMethod; courierId?: string | null; note?: string | null; userId: string }): Promise<string | null> {
  return run(async (tx) => {
    await lockClient(tx, p.clientId);
    const [account] = await loadAccounts({ id: p.clientId }, tx);
    const err = checkPayout({ amount: p.amount, balance: account!.balance, expected: p.expected });
    if (err) throw new ActionError(err);
    let fromCash = 0;
    if (p.courierId) {
      await lockCourier(tx, p.courierId);
      const held = (await cashHeld(p.courierId, tx)).get(p.courierId)?.amount ?? 0;
      fromCash = splitPayout(p.amount, held).fromCash;
    }
    await tx.clientPayout.create({
      data: { clientId: p.clientId, amount: p.amount, method: p.method, courierId: p.courierId ?? null, fromCash, note: p.note || null, recordedById: p.userId },
    });
  });
}

/**
 * Cancels a reimbursement recorded by mistake: the client is owed the money again and the courier holds their cash again.
 * Both rows stay in the account. Returns an error key or null.
 */
export function cancelPayout(p: { payoutId: string; reason: string | null; userId: string }): Promise<string | null> {
  return run(async (tx) => {
    if (!p.reason) throw new ActionError("cancelReasonRequired");
    const found = await tx.clientPayout.findUnique({ where: { id: p.payoutId }, select: { clientId: true } });
    if (!found) throw new ActionError("notFound");
    await lockClient(tx, found.clientId);
    const o = await tx.clientPayout.findUniqueOrThrow({ where: { id: p.payoutId }, include: { reversal: { select: { id: true } } } });
    if (o.reversal || o.reversalOfId) throw new ActionError("payoutCancelled");
    if (o.courierId) await lockCourier(tx, o.courierId);
    await tx.clientPayout.create({
      data: { clientId: o.clientId, amount: -o.amount, method: o.method, courierId: o.courierId, fromCash: -o.fromCash, note: p.reason, recordedById: p.userId, reversalOfId: o.id },
    });
  });
}
