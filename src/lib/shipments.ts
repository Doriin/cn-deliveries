import type { FeeMode, PaymentMethod, Prisma, Shipment, ShipmentSource, ShipmentStatus, ShipmentType } from "@prisma/client";
import { db } from "./db";
import { calculateFee, volumeFee } from "./pricing";
import { validateTransition } from "./status";
import { normalizeLocality } from "./text";
import { nextTrackingNo } from "./tracking";
import { checkDetailsChange, checkPaymentChange, DETAIL_FIELDS, diffDetails, undoTarget, type PaymentValues } from "./corrections";

type Tx = Prisma.TransactionClient;

export type ShipmentInput = {
  clientId: string;
  senderName?: string | null;
  senderPhone?: string | null;
  senderAddress?: string | null;
  recipientName: string;
  recipientPhone: string;
  backupPhone?: string | null;
  recipientAddress: string;
  recipientLocality?: string | null;
  zoneId?: string | null;
  weightGrams: number;
  pieces: number;
  type: ShipmentType;
  contents?: string | null;
  codAmount: number;
  /** When set, overrides the calculated fee. */
  feeOverride?: number | null;
  feeMode?: FeeMode | null;
  desiredDate?: Date | null;
  notes?: string | null;
  courierId?: string | null;
};

export async function resolveZoneId(locality: string | null | undefined, tx: Tx = db): Promise<string | null> {
  if (!locality) return null;
  const key = normalizeLocality(locality);
  if (!key) return null;
  const hit = await tx.locality.findUnique({ where: { key } });
  return hit?.zoneId ?? null;
}

/** An order's delivery fee (`override`: typed by hand) and its fee at the monthly volume price. */
export async function feesFor(clientId: string, zoneId: string | null, weightGrams: number, override: number | null = null, tx: Tx = db): Promise<{ deliveryFee: number; volumeFee: number | null }> {
  const zone = zoneId ? await tx.zone.findUnique({ where: { id: zoneId }, include: { clientPrices: { where: { clientId } } } }) : null;
  if (!zone) return { deliveryFee: override ?? 0, volumeFee: null };
  const rule = { includedKg: zone.includedKg, extraPerKg: zone.extraPerKg, weightGrams };
  const deliveryFee = override ?? calculateFee({ ...rule, basePrice: zone.clientPrices[0]?.price ?? zone.basePrice });
  return { deliveryFee, volumeFee: volumeFee({ ...rule, basePrice: zone.basePrice, volumePrice: zone.volumePrice, deliveryFee, manual: override !== null }) };
}

async function buildData(input: ShipmentInput, tx: Tx) {
  const zoneId = input.zoneId || (await resolveZoneId(input.recipientLocality, tx));
  const overridden = input.feeOverride !== null && input.feeOverride !== undefined;
  const fees = await feesFor(input.clientId, zoneId, input.weightGrams, input.feeOverride ?? null, tx);
  const client = await tx.client.findUniqueOrThrow({ where: { id: input.clientId } });
  return {
    clientId: input.clientId,
    senderName: input.senderName || null,
    senderPhone: input.senderPhone || null,
    senderAddress: input.senderAddress || null,
    recipientName: input.recipientName,
    recipientPhone: input.recipientPhone,
    backupPhone: input.backupPhone || null,
    recipientAddress: input.recipientAddress,
    recipientLocality: input.recipientLocality || null,
    zoneId: zoneId || null,
    weightGrams: input.weightGrams,
    pieces: input.pieces,
    type: input.type,
    contents: input.contents || null,
    codAmount: input.codAmount,
    ...fees,
    feeOverridden: overridden,
    feeMode: input.feeMode ?? client.feeMode,
    codFeeBps: client.codFeeBps,
    desiredDate: input.desiredDate ?? null,
    notes: input.notes || null,
    courierId: input.courierId || null,
  };
}

/** Queues the new status for the shop that sent the order. */
const shopPush = (s: { connectionId: string | null }) => (s.connectionId ? { shopNeedsPush: true, shopPushTries: 0, shopPushAfter: null } : {});

async function checkCourier(tx: Tx, courierId: string | null) {
  if (!courierId) return;
  const courier = await tx.user.findUnique({ where: { id: courierId, role: "COURIER", active: true }, select: { id: true } });
  if (!courier) throw new ActionError("invalidCourier");
}

export async function createShipment(
  input: ShipmentInput,
  opts: { userId?: string | null; source?: ShipmentSource; sheetRowKey?: string | null; shop?: { connectionId: string; externalRef: string; externalNumber: string | null } } = {},
) {
  return db.$transaction(async (tx) => {
    const data = await buildData(input, tx);
    await checkCourier(tx, data.courierId);
    const trackingNo = await nextTrackingNo(tx);
    return tx.shipment.create({
      data: {
        ...data,
        trackingNo,
        source: opts.source ?? "MANUAL",
        sheetRowKey: opts.sheetRowKey ?? null,
        sheetNeedsSync: opts.source === "SHEET",
        ...opts.shop,
        events: { create: { toStatus: "NEW", userId: opts.userId ?? null } },
      },
    });
  });
}

/** Makes changes to one order wait for each other (a client editing it while the courier picks it up). */
async function lockShipment(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "Shipment" WHERE id = ${id} FOR NO KEY UPDATE`;
}

/**
 * Saves corrected order details. Every changed field is written into the order's history. Throws ActionError.
 * `details` can be worked out from the order as it is at that moment (and may throw ActionError to refuse).
 */
export async function updateShipment(id: string, details: ShipmentInput | ((current: Shipment) => ShipmentInput), userId?: string | null) {
  return db.$transaction(async (tx) => {
    await lockShipment(tx, id);
    const current = await tx.shipment.findUniqueOrThrow({ where: { id }, include: { codPayments: { select: { amount: true } } } });
    const data = await buildData(typeof details === "function" ? details(current) : details, tx);
    if (data.courierId !== current.courierId) await checkCourier(tx, data.courierId);
    const err = checkDetailsChange({ status: current.status, codAmount: data.codAmount, paid: current.codPayments.reduce((a, p) => a + p.amount, 0) });
    if (err) throw new ActionError(err);
    const changed = diffDetails(current, data, DETAIL_FIELDS);
    const saved = await tx.shipment.update({
      where: { id },
      // The order keeps the COD percentage it was created with, unless it moves to another client.
      data: { ...data, codFeeBps: data.clientId === current.clientId ? current.codFeeBps : data.codFeeBps, sheetNeedsSync: current.source === "SHEET" ? true : current.sheetNeedsSync },
    });
    if (Object.keys(changed).length) {
      await tx.shipmentChange.create({ data: { shipmentId: id, kind: "DETAILS", data: await readableIds(changed, tx), userId: userId ?? null } });
    }
    return saved;
  });
}

/** Sets the recipient's backup phone on one of a client's orders, while `allowed` says the order still takes it. Throws ActionError. */
export async function setBackupPhone(c: { shipmentId: string; clientId: string; phone: string | null; userId: string; allowed: (s: ShipmentStatus) => boolean }) {
  return db.$transaction(async (tx) => {
    await lockShipment(tx, c.shipmentId);
    const current = await tx.shipment.findFirst({ where: { id: c.shipmentId, clientId: c.clientId } });
    if (!current) throw new ActionError("notFound");
    if (!c.allowed(current.status)) throw new ActionError("tooLateToChange");
    if (current.backupPhone === c.phone) return;
    await tx.shipment.update({ where: { id: current.id }, data: { backupPhone: c.phone } });
    await tx.shipmentChange.create({ data: { shipmentId: current.id, kind: "DETAILS", data: { backupPhone: [current.backupPhone, c.phone] }, userId: c.userId } });
  });
}

/** Courier, client and zone are stored by id; the history keeps their names so it stays readable later. */
async function readableIds(changed: Record<string, [string | number | null, string | number | null]>, tx: Tx) {
  const name = async (field: string, v: string | number | null) => {
    if (typeof v !== "string") return v;
    if (field === "courierId") return (await tx.user.findUnique({ where: { id: v }, select: { name: true } }))?.name ?? v;
    if (field === "clientId") return (await tx.client.findUnique({ where: { id: v }, select: { name: true } }))?.name ?? v;
    if (field === "zoneId") return (await tx.zone.findUnique({ where: { id: v }, select: { code: true } }))?.code ?? v;
    return v;
  };
  const out: Record<string, [string | number | null, string | number | null]> = {};
  for (const [f, [a, b]] of Object.entries(changed)) out[f] = [await name(f, a), await name(f, b)];
  return out;
}

export type StatusChange = {
  shipmentId: string;
  to: ShipmentStatus;
  reason?: string | null;
  note?: string | null;
  newDate?: Date | null;
  userId?: string | null;
  receivedBy?: string | null;
  photoPath?: string | null;
  signaturePath?: string | null;
  /** Refuse unless the order is still in one of these statuses. */
  onlyFrom?: ShipmentStatus[];
};

/** Thrown inside a transaction to roll it back and report an error key (under `errors.`). */
export class ActionError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

async function changeStatusTx(tx: Tx, c: StatusChange): Promise<void> {
  await lockShipment(tx, c.shipmentId);
  const s = await tx.shipment.findUnique({ where: { id: c.shipmentId }, include: { codPayments: true } });
  if (!s) throw new ActionError("notFound");
  if (c.onlyFrom && !c.onlyFrom.includes(s.status)) throw new ActionError("tooLateToChange");
  const codPaid = s.codPayments.reduce((a, p) => a + p.amount, 0);
  const err = validateTransition({ from: s.status, to: c.to, reason: c.reason, codAmount: s.codAmount, codPaid, newDate: c.newDate });
  if (err) throw new ActionError(err);
  await tx.shipment.update({
    where: { id: s.id },
    data: {
      status: c.to,
      statusReason: c.reason || null,
      desiredDate: c.to === "POSTPONED" ? c.newDate : undefined,
      deliveredAt: c.to === "DELIVERED" ? new Date() : undefined,
      sheetNeedsSync: s.source === "SHEET" ? true : undefined,
      ...shopPush(s),
    },
  });
  await tx.statusEvent.create({
    data: {
      shipmentId: s.id,
      fromStatus: s.status,
      toStatus: c.to,
      reason: c.reason || null,
      note: c.note || null,
      userId: c.userId ?? null,
      receivedBy: c.receivedBy || null,
      photoPath: c.photoPath || null,
      signaturePath: c.signaturePath || null,
    },
  });
}

export type CodInput = {
  shipmentId: string;
  amount: number;
  method: PaymentMethod;
  receiptNo?: string | null;
  courierId?: string | null;
  userId?: string | null;
};

async function recordCodTx(tx: Tx, p: CodInput): Promise<void> {
  if (p.amount <= 0) throw new ActionError("invalidAmount");
  if (p.method === "CASH_RECEIPT" && !p.receiptNo) throw new ActionError("receiptRequired");
  const s = await tx.shipment.findUnique({ where: { id: p.shipmentId } });
  if (!s) throw new ActionError("notFound");
  await tx.codPayment.create({
    data: {
      shipmentId: p.shipmentId,
      amount: p.amount,
      method: p.method,
      receiptNo: p.receiptNo || null,
      courierId: p.courierId ?? s.courierId,
      recordedById: p.userId ?? null,
    },
  });
}

/** Runs a transaction; an ActionError rolls it back and becomes the returned error key. */
export async function run(fn: (tx: Tx) => Promise<void>): Promise<string | null> {
  try {
    await db.$transaction(fn);
    return null;
  } catch (e) {
    if (e instanceof ActionError) return e.code;
    throw e;
  }
}

/** The only way to change a shipment status. Returns an error key (under `errors.`) or null. */
export function changeStatus(c: StatusChange): Promise<string | null> {
  return run((tx) => changeStatusTx(tx, c));
}

export function recordCod(p: CodInput): Promise<string | null> {
  return run((tx) => recordCodTx(tx, p));
}

/** Records an optional COD payment and changes the status atomically (used by the courier app). */
export function recordCodAndChangeStatus(cod: CodInput | null, c: StatusChange): Promise<string | null> {
  return run(async (tx) => {
    if (cod) await recordCodTx(tx, cod);
    await changeStatusTx(tx, c);
  });
}

export async function assignCourier(ids: string[], courierId: string | null) {
  await db.shipment.updateMany({ where: { id: { in: ids } }, data: { courierId } });
}

/** Saves the delivery date and courier together and records the changes in the order history. */
export function scheduleShipment(id: string, data: { desiredDate: Date | null; courierId: string | null }, userId: string): Promise<string | null> {
  return run(async (tx) => {
    const current = await tx.shipment.findUnique({ where: { id }, select: { desiredDate: true, courierId: true } });
    if (!current) throw new ActionError("notFound");
    const changed = diffDetails(current, data, ["desiredDate", "courierId"]);
    if (!Object.keys(changed).length) return;
    if (data.courierId !== current.courierId) await checkCourier(tx, data.courierId);
    const updated = await tx.shipment.updateMany({ where: { id, ...current }, data });
    if (!updated.count) throw new ActionError("scheduleChanged");
    await tx.shipmentChange.create({ data: { shipmentId: id, kind: "DETAILS", data: await readableIds(changed, tx), userId } });
  });
}

/**
 * Corrects or deletes (`next: null`) a COD payment entered by mistake. Cash the office already received keeps its amount
 * and method; a delivered order keeps enough COD. The change is written into the order's history. Returns an error key or null.
 */
export function fixPayment(p: { paymentId: string; next: PaymentValues | null; userId?: string | null }): Promise<string | null> {
  return run(async (tx) => {
    const pay = await tx.codPayment.findUnique({ where: { id: p.paymentId }, include: { shipment: { include: { codPayments: { select: { id: true, amount: true } } } } } });
    if (!pay) throw new ActionError("notFound");
    const current: PaymentValues = { amount: pay.amount, method: pay.method, receiptNo: pay.receiptNo };
    const next = p.next && { ...p.next, receiptNo: p.next.receiptNo || null };
    const paidOthers = pay.shipment.codPayments.filter((x) => x.id !== pay.id).reduce((a, x) => a + x.amount, 0);
    const err = checkPaymentChange({ current, next, handedOver: !!pay.handoverId, status: pay.shipment.status, codAmount: pay.shipment.codAmount, paidOthers });
    if (err) throw new ActionError(err);
    if (!next) {
      await tx.codPayment.delete({ where: { id: pay.id } });
      await tx.shipmentChange.create({ data: { shipmentId: pay.shipmentId, kind: "PAYMENT_DELETED", data: { before: current }, userId: p.userId ?? null } });
      return;
    }
    if (next.amount === current.amount && next.method === current.method && next.receiptNo === current.receiptNo) return;
    await tx.codPayment.update({ where: { id: pay.id }, data: next });
    await tx.shipmentChange.create({ data: { shipmentId: pay.shipmentId, kind: "PAYMENT_EDITED", data: { before: current, after: next }, userId: p.userId ?? null } });
  });
}

/**
 * Office correction for a status set by mistake: the latest step is marked undone (it stays in the history, crossed out,
 * with who and why) and the order goes back to the step before. The only status change outside changeStatus().
 */
export function undoLastStatus(u: { shipmentId: string; reason: string | null; userId?: string | null }): Promise<string | null> {
  return run(async (tx) => {
    const reason = u.reason?.trim();
    if (!reason) throw new ActionError("undoReasonRequired");
    const s = await tx.shipment.findUnique({ where: { id: u.shipmentId }, include: { events: true } });
    if (!s) throw new ActionError("notFound");
    const target = undoTarget(s.events, s.status);
    if (!target) throw new ActionError("nothingToUndo");
    await tx.statusEvent.update({ where: { id: target.event.id }, data: { undoneAt: new Date(), undoneById: u.userId ?? null, undoReason: reason } });
    await tx.shipment.update({
      where: { id: s.id },
      data: {
        status: target.back,
        statusReason: target.reason,
        deliveredAt: target.event.toStatus === "DELIVERED" ? null : undefined,
        sheetNeedsSync: s.source === "SHEET" ? true : undefined,
        ...shopPush(s),
      },
    });
  });
}
