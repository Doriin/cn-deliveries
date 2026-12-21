import type { EntryKind, PayoutMethod, Prisma, ShipmentStatus } from "@prisma/client";
import { db } from "./db";
import { ACCOUNT_STATUSES, applyVolume, awaitingBank, BANK_METHODS, checkPayout, checkReceipt, clientLedger, closedAt, needsBankCheck, payableNow, splitPayout, type BookedItem, type Closed } from "./accounts";
import { monthBounds, todayMD } from "./dates";
import { bookMonth, firstOpenMonth, monthOver, type StatementSummary } from "./statements";
import { cashHeld, lockCourier } from "./cash";
import { ActionError, keepSend, run } from "./shipments";
import type { Send } from "./formSend";

type Tx = Prisma.TransactionClient;

/**
 * Clients with every movement of their account and the balance owed to them now (negative: the client owes us).
 * `pending`: card and transfer money the office has not seen in the bank yet; `payable`: what may be paid to them now.
 */
export async function loadAccounts(where?: Prisma.ClientWhereInput, tx: Tx = db) {
  const lastClosed = await lastClosedMonth(tx);
  const clients = await tx.client.findMany({
    where,
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, contactName: true, phone: true, address: true, feeMode: true, codFeeBps: true, active: true,
      shipments: {
        where: { status: { in: ACCOUNT_STATUSES } },
        select: {
          id: true, trackingNo: true, recipientName: true, status: true, deliveredAt: true, updatedAt: true, deliveryFee: true, volumeFee: true, feeMode: true, codFeeBps: true,
          codPayments: { select: { amount: true, method: true, confirmedAt: true } },
          events: { where: { toStatus: "RETURNED", undoneAt: null }, select: { createdAt: true }, orderBy: { createdAt: "desc" } },
        },
      },
      payouts: {
        select: {
          id: true, amount: true, method: true, fromCash: true, note: true, createdAt: true, reversalOfId: true,
          courier: { select: { name: true } }, recordedBy: { select: { name: true } }, reversal: { select: { id: true } },
        },
      },
      entries: {
        select: {
          id: true, kind: true, amount: true, method: true, note: true, createdAt: true, reversalOfId: true,
          recordedBy: { select: { name: true } }, reversedBy: { select: { id: true } }, shipment: { select: { id: true, trackingNo: true } },
        },
      },
      statements: lastClosed ? { select: { data: true }, orderBy: { month: "asc" } } : false,
    },
  });
  const until = lastClosed ? monthBounds(lastClosed).end : null;
  return clients.map(({ shipments, payouts, entries, statements, ...client }) => {
    const orders = shipments.map(({ codPayments, events, deliveredAt, updatedAt, ...s }) => ({
      ...s,
      codPaid: codPayments.reduce((a, p) => a + p.amount, 0),
      codPending: codPayments.reduce((a, p) => a + (needsBankCheck(p.method) && !p.confirmedAt ? p.amount : 0), 0),
      closedAt: closedAt({ status: s.status, deliveredAt, returnedAt: events[0]?.createdAt }) ?? updatedAt,
    }));
    const closed: Closed | null = until && { until, booked: (statements ?? []).flatMap((st) => (st.data as unknown as StatementData).items) };
    const ledger = clientLedger(orders, payouts, entries, closed);
    const balance = ledger.at(-1)?.balance ?? 0;
    const pending = awaitingBank(orders);
    return { client, ledger, balance, pending, payable: payableNow(balance, pending) };
  });
}

export type ClientAccount = Awaited<ReturnType<typeof loadAccounts>>[number];

/** What a Statement row keeps in `data`. */
export type StatementData = { items: BookedItem[]; summary: StatementSummary };

/** The last month closed for every client, YYYY-MM, or null. */
export async function lastClosedMonth(tx: Tx = db): Promise<string | null> {
  const last = await tx.monthClose.findFirst({ orderBy: { month: "desc" }, select: { month: true } });
  return last?.month ?? null;
}

/** The month to close next and whether it is over already. Null: nothing to close yet. */
export async function nextMonthToClose(accounts: ClientAccount[], tx: Tx = db): Promise<{ month: string; ready: boolean } | null> {
  const first = accounts.flatMap((a) => a.ledger.slice(0, 1).map((l) => todayMD(l.at).slice(0, 7))).sort()[0] ?? null;
  const month = firstOpenMonth(await lastClosedMonth(tx), first);
  return month ? { month, ready: monthOver(month, todayMD()) } : null;
}

/**
 * Closes a month for every client: each one with activity gets a statement, numbered within its year, that freezes the
 * month's orders. Months close in order and only once over. Returns an error key or null.
 */
export function closeMonth(month: string, userId: string): Promise<string | null> {
  return run(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('month-close'))`;
    const accounts = await loadAccounts(undefined, tx);
    const next = await nextMonthToClose(accounts, tx);
    if (!next || next.month !== month) throw new ActionError("monthNotNext");
    if (!next.ready) throw new ActionError("monthNotOver");
    const { start, end } = monthBounds(month);
    const year = Number(month.slice(0, 4));
    let seq = (await tx.statement.aggregate({ where: { year }, _max: { seq: true } }))._max.seq ?? 0;
    for (const a of accounts) {
      const { items, summary, active } = bookMonth(a.ledger, start, end);
      if (!active) continue;
      const data: StatementData = { items, summary };
      await tx.statement.create({
        data: { clientId: a.client.id, month, year, seq: ++seq, data: data as unknown as Prisma.InputJsonValue, invoice: summary.invoice, closedById: userId },
      });
    }
    await tx.monthClose.create({ data: { month, closedById: userId } });
  });
}

/** The client paid a statement's invoice, or the office takes that back. Their balance stays as it is. Returns an error key or null. */
export async function setStatementPaid(id: string, paid: boolean, userId: string, clientId?: string): Promise<string | null> {
  const r = await db.statement.updateMany({ where: { id, clientId, paidAt: paid ? null : { not: null } }, data: paid ? { paidAt: new Date(), paidById: userId } : { paidAt: null, paidById: null } });
  return r.count ? null : "notFound";
}

/**
 * The office writes money in a client's account: a payment received from them, up to what they owe there, or a compensation
 * for a lost parcel (one per parcel). Returns an error key or null.
 */
export function recordEntry(e: { clientId: string; kind: EntryKind; amount: number | null; method?: PayoutMethod | null; shipmentId?: string | null; note?: string | null; userId: string }): Promise<string | null> {
  return run(async (tx) => {
    if (e.amount === null || e.amount <= 0) throw new ActionError("invalidAmount");
    await lockClient(tx, e.clientId);
    if (e.kind === "COMPENSATION") {
      const s = e.shipmentId ? await tx.shipment.findUnique({ where: { id: e.shipmentId }, select: { clientId: true, status: true } }) : null;
      if (!s || s.clientId !== e.clientId) throw new ActionError("notFound");
      if (s.status !== "LOST") throw new ActionError("notLost");
      const open = await tx.clientEntry.count({ where: { shipmentId: e.shipmentId, kind: "COMPENSATION", reversalOfId: null, reversedBy: null } });
      if (open > 0) throw new ActionError("alreadyCompensated");
    } else {
      if (e.method !== "CASH" && e.method !== "TRANSFER") throw new ActionError("methodRequired");
      const [account] = await loadAccounts({ id: e.clientId }, tx);
      if (!account) throw new ActionError("notFound");
      const err = checkReceipt({ amount: e.amount, balance: account.balance });
      if (err) throw new ActionError(err);
    }
    await tx.clientEntry.create({
      data: { clientId: e.clientId, kind: e.kind, amount: e.amount, method: e.kind === "RECEIPT" ? e.method : null, shipmentId: e.kind === "COMPENSATION" ? e.shipmentId : null, note: e.note || null, recordedById: e.userId },
    });
  });
}

/** Cancels an entry written by mistake: a second row with the opposite amount. Returns an error key or null. */
export function cancelEntry(p: { entryId: string; reason: string | null; userId: string }): Promise<string | null> {
  return run(async (tx) => {
    if (!p.reason) throw new ActionError("cancelReasonRequired");
    const found = await tx.clientEntry.findUnique({ where: { id: p.entryId }, select: { clientId: true } });
    if (!found) throw new ActionError("notFound");
    await lockClient(tx, found.clientId);
    const o = await tx.clientEntry.findUniqueOrThrow({ where: { id: p.entryId }, include: { reversedBy: { select: { id: true } } } });
    if (o.reversedBy || o.reversalOfId) throw new ActionError("payoutCancelled");
    await tx.clientEntry.create({
      data: { clientId: o.clientId, kind: o.kind, amount: -o.amount, method: o.method, shipmentId: o.shipmentId, note: p.reason, recordedById: p.userId, reversalOfId: o.id },
    });
  });
}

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

/** Card and transfer payments the office has not yet seen arrive in the bank, oldest first. */
export function loadBankChecks() {
  return db.codPayment.findMany({
    where: { confirmedAt: null, method: { in: BANK_METHODS } },
    orderBy: { collectedAt: "asc" },
    include: { courier: { select: { name: true } }, shipment: { select: { id: true, trackingNo: true, client: { select: { name: true } } } } },
  });
}

/** The office saw these card and transfer payments arrive in the bank: from now on they can be paid to the client. Returns how many. */
export async function confirmBankPayments(ids: string[], userId: string): Promise<number> {
  if (ids.length === 0) return 0;
  const r = await db.codPayment.updateMany({
    where: { id: { in: ids }, confirmedAt: null, method: { in: BANK_METHODS } },
    data: { confirmedAt: new Date(), confirmedById: userId },
  });
  return r.count;
}

/** Makes reimbursements of one client wait for each other, so a balance is never paid twice. */
async function lockClient(tx: Tx, clientId: string) {
  const rows = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Client" WHERE id = ${clientId} FOR NO KEY UPDATE`;
  if (rows.length === 0) throw new ActionError("notFound");
}

/**
 * Records money given to a client. With a `courierId` it comes out of the cash that courier collected, and the missing part
 * from the office. `expected` is the payable amount the person saw; `send` the form it came from, so that it is recorded
 * once. Returns an error key or null.
 */
export function recordPayout(p: { clientId: string; amount: number; expected: number; method: PayoutMethod; courierId?: string | null; note?: string | null; userId: string; send?: Send | null }): Promise<string | null> {
  return run(async (tx) => {
    await lockClient(tx, p.clientId);
    const [account] = await loadAccounts({ id: p.clientId }, tx);
    const err = checkPayout({ amount: p.amount, payable: account!.payable, expected: p.expected });
    if (err) throw new ActionError(err);
    let fromCash = 0;
    if (p.courierId) {
      await lockCourier(tx, p.courierId);
      const held = (await cashHeld(p.courierId, tx)).get(p.courierId)?.amount ?? 0;
      fromCash = splitPayout(p.amount, held).fromCash;
    }
    const payout = await tx.clientPayout.create({
      data: { clientId: p.clientId, amount: p.amount, method: p.method, courierId: p.courierId ?? null, fromCash, note: p.note || null, recordedById: p.userId },
    });
    await keepSend(tx, p.send, payout.id);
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
