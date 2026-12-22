import { Prisma, type ChangeKind, type CodPayment, type FeeMode, type LateDecision, type LateStep, type PaymentMethod, type Shipment, type ShipmentSource, type ShipmentStatus, type ShipmentType } from "@prisma/client";
import { db } from "./db";
import { calculateFee, volumeFee } from "./pricing";
import { checkCodPayment, FINAL_STATUSES, TRANSITIONS, validateTransition, wasPickedUp } from "./status";
import { dayPassed, todayMD } from "./dates";
import { normalizeLocality } from "./text";
import { nextTrackingNo } from "./tracking";
import { checkCodChange, checkPaymentChange, DETAIL_FIELDS, deliveryPayments, diffDetails, keepsFees, LATE_UNDO_REASON, undoTarget, type PaymentValues } from "./corrections";
import { reverseEntry } from "./clientEntries";
import { lockClient, lockCourier, lockShipment } from "./locks";
import { planRecipientChange, RECIPIENT_FIELDS, type RecipientInput } from "./recipientChange";
import { sameKey } from "./trackLink";
import type { Send } from "./formSend";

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
  opts: { userId?: string | null; source?: ShipmentSource; sheetRowKey?: string | null; shop?: { connectionId: string; externalRef: string; externalNumber: string | null; sheetInput: Prisma.InputJsonValue }; send?: Send | null } = {},
) {
  return db.$transaction(async (tx) => {
    const data = await buildData(input, tx);
    await checkCourier(tx, data.courierId);
    const trackingNo = await nextTrackingNo(tx);
    const s = await tx.shipment.create({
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
    await keepSend(tx, opts.send, s.id);
    return s;
  });
}

/**
 * Saves corrected order details. Every changed field is written into the order's history. Throws ActionError.
 * `details` can be worked out from the order as it is at that moment (and may throw ActionError to refuse).
 * `version` is the order's `updatedAt` (ms) as the person saw it: a save over changes made meanwhile is refused.
 * The order keeps the fee it was charged unless the client, zone or weight changed or another fee was typed. A new COD on a
 * delivered order corrects its payment too (`checkCodChange()`).
 * `also`: how the history names the change (a client's sheet or shop), and more fields to save with it.
 */
export async function updateShipment(
  id: string,
  details: ShipmentInput | ((current: Shipment) => ShipmentInput),
  userId?: string | null,
  version?: number | null,
  also: { kind?: ChangeKind; data?: Pick<Prisma.ShipmentUncheckedUpdateInput, "sheetInput" | "sheetIssue" | "sheetPending"> } = {},
) {
  return db.$transaction(async (tx) => {
    await lockShipment(tx, id);
    const current = await tx.shipment.findUniqueOrThrow({ where: { id } });
    if (version != null && current.updatedAt.getTime() !== version) throw new ActionError("changedMeanwhile");
    // Cleared after 12 months (src/lib/retention.ts): an edit would have to type the removed details in again.
    if (current.personalDataRemovedAt) throw new ActionError("personalDataRemoved");
    const input = typeof details === "function" ? details(current) : details;
    const built = await buildData(input, tx);
    const data = keepsFees(current, { ...built, feeOverride: input.feeOverride ?? null })
      ? { ...built, deliveryFee: current.deliveryFee, volumeFee: current.volumeFee, feeOverridden: current.feeOverridden }
      : built;
    if (data.courierId !== current.courierId) await checkCourier(tx, data.courierId);
    if (data.codAmount !== current.codAmount) await codChangeTx(tx, current, data.codAmount, userId);
    const changed = diffDetails(current, data, DETAIL_FIELDS);
    const saved = await tx.shipment.update({
      where: { id },
      // The order keeps the COD percentage it was created with, unless it moves to another client.
      data: { ...also.data, ...data, codFeeBps: data.clientId === current.clientId ? current.codFeeBps : data.codFeeBps, sheetNeedsSync: current.source === "SHEET" ? true : current.sheetNeedsSync },
    });
    if (Object.keys(changed).length) {
      await tx.shipmentChange.create({ data: { shipmentId: id, kind: also.kind ?? "DETAILS", data: await readableIds(changed, tx), userId: userId ?? null } });
    }
    return saved;
  });
}

/** What a corrected COD does to the payments of an order; refuses it when they cannot follow. */
async function codChangeTx(tx: Tx, s: Shipment, codAmount: number, userId?: string | null) {
  const load = () => tx.codPayment.findMany({ where: { shipmentId: s.id } });
  // Waits for a cash handover in progress, then reads again: the payment may be in it.
  for (const courierId of [...new Set((await load()).flatMap((p) => p.courierId ?? []))].sort()) await lockCourier(tx, courierId);
  const payments = await load();
  const { error, payment } = checkCodChange({ status: s.status, before: s.codAmount, after: codAmount, payments });
  if (error) throw new ActionError(error);
  const old = payment && payments.find((p) => p.id === payment.id);
  if (old) await savePayment(tx, old, payment.amount > 0 ? { amount: payment.amount, method: old.method, receiptNo: old.receiptNo } : null, userId);
}

/** Writes a corrected payment, or deletes it (`next` null), with the change in the order's history. */
async function savePayment(tx: Tx, pay: CodPayment, next: PaymentValues | null, userId?: string | null) {
  const before: PaymentValues = { amount: pay.amount, method: pay.method, receiptNo: pay.receiptNo };
  if (next) await tx.codPayment.update({ where: { id: pay.id }, data: next });
  else await tx.codPayment.delete({ where: { id: pay.id } });
  await tx.shipmentChange.create({
    data: { shipmentId: pay.shipmentId, kind: next ? "PAYMENT_EDITED" : "PAYMENT_DELETED", data: next ? { before, after: next } : { before }, userId: userId ?? null },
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

/**
 * The recipient changes the delivery from the tracking page (rules in `src/lib/recipientChange.ts`): at once, without the
 * office, and with a line in the order's history. A failed delivery goes to the day they chose. `key`: the parcel's `trackKey`.
 * Returns an error key or null.
 */
export function changeByRecipient(c: RecipientInput & { trackingNo: string; key: string | null }): Promise<string | null> {
  return run(async (tx) => {
    const found = await tx.shipment.findUnique({ where: { trackingNo: c.trackingNo }, select: { id: true, trackKey: true } });
    if (!found || !sameKey(c.key, found.trackKey)) throw new ActionError("notFound");
    await lockShipment(tx, found.id);
    const s = await tx.shipment.findUniqueOrThrow({
      where: { id: found.id },
      include: { events: { select: { toStatus: true, undoneAt: true } }, _count: { select: { changes: { where: { kind: "RECIPIENT" } } } } },
    });
    const plan = planRecipientChange({ ...s, pickedUp: wasPickedUp(s.events), changes: s._count.changes }, c, todayMD());
    if (plan.error !== undefined) throw new ActionError(plan.error);
    const { changed, postpone } = plan;
    // The same form sent twice.
    if (!Object.keys(changed).length) return;
    await tx.shipment.update({ where: { id: s.id }, data: { ...changed, sheetNeedsSync: s.source === "SHEET" ? true : undefined } });
    await tx.shipmentChange.create({ data: { shipmentId: s.id, kind: "RECIPIENT", data: diffDetails(s, { ...s, ...changed }, RECIPIENT_FIELDS) } });
    if (postpone) await changeStatusTx(tx, { shipmentId: s.id, to: "POSTPONED", newDate: changed.desiredDate, onlyFrom: ["FAILED_ATTEMPT"] });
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
  /** Goes through this status first, in the same transaction: a failed delivery that works on the next try. */
  via?: ShipmentStatus;
  /** When a driver without signal did it: the step, and money taken with it, keep that time. */
  madeAt?: Date | null;
  /** When such a step reached the office, if it is not recorded at once. */
  arrivedAt?: Date;
};

/** Thrown inside a transaction to roll it back and report an error key (under `errors.`). */
export class ActionError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/**
 * Keeps the one-time key of the form being saved, with the id of what it recorded (`src/lib/formSend.ts`). Called last in the
 * transaction: when the same send was saved meanwhile, everything done here is rolled back.
 */
export async function keepSend(tx: Tx, send: Send | null | undefined, ref: string): Promise<void> {
  if (!send) return;
  const { count } = await tx.formSend.createMany({ data: [{ ...send, ref }], skipDuplicates: true });
  if (!count) throw new ActionError("alreadySaved");
}

/** The time of a step made earlier: after the step it follows, even if the phone's clock says otherwise, and never in the future. */
async function madeTime(tx: Tx, shipmentId: string, madeAt: Date): Promise<Date> {
  await lockShipment(tx, shipmentId);
  const last = await tx.statusEvent.findFirst({ where: { shipmentId, undoneAt: null }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  // Two milliseconds: room for a `via` step in between.
  return new Date(Math.min(Date.now(), Math.max(madeAt.getTime(), (last?.createdAt.getTime() ?? 0) + 2)));
}

/**
 * `between` runs after the `via` step and before the last one (a COD payment taken once the parcel is out again), with the time
 * of a step made earlier. Returns the id of the last step.
 */
async function changeStatusTx(tx: Tx, { via, madeAt, arrivedAt: reached, ...c }: StatusChange, between?: (at?: Date) => Promise<void>): Promise<string> {
  const made = madeAt ? await madeTime(tx, c.shipmentId, madeAt) : undefined;
  const arrivedAt = made && (reached ?? new Date());
  if (!via) {
    await between?.(made);
    return stepTx(tx, c, made, arrivedAt);
  }
  // A millisecond apart, so the history keeps the two steps in order.
  const at = made ?? new Date();
  await stepTx(tx, { shipmentId: c.shipmentId, to: via, userId: c.userId, onlyFrom: c.onlyFrom }, new Date(at.getTime() - 1), arrivedAt);
  await between?.(made);
  return stepTx(tx, { ...c, onlyFrom: undefined }, at, arrivedAt);
}

async function stepTx(tx: Tx, c: Omit<StatusChange, "via" | "madeAt" | "arrivedAt">, at?: Date, arrivedAt?: Date): Promise<string> {
  await lockShipment(tx, c.shipmentId);
  const s = await tx.shipment.findUnique({ where: { id: c.shipmentId }, include: { codPayments: true, events: { select: { toStatus: true, undoneAt: true } } } });
  if (!s) throw new ActionError("notFound");
  if (c.onlyFrom && !c.onlyFrom.includes(s.status)) throw new ActionError("tooLateToChange");
  const codPaid = s.codPayments.reduce((a, p) => a + p.amount, 0);
  const err = validateTransition({ from: s.status, to: c.to, reason: c.reason, codAmount: s.codAmount, codPaid, newDate: c.newDate, today: todayMD(at), pickedUp: wasPickedUp(s.events) });
  if (err) throw new ActionError(err);
  await tx.shipment.update({
    where: { id: s.id },
    data: {
      status: c.to,
      statusReason: c.reason || null,
      desiredDate: c.to === "POSTPONED" ? c.newDate : undefined,
      deliveredAt: c.to === "DELIVERED" ? (at ?? new Date()) : undefined,
      sheetNeedsSync: s.source === "SHEET" ? true : undefined,
      ...shopPush(s),
    },
  });
  const event = await tx.statusEvent.create({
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
      createdAt: at,
      arrivedAt,
    },
  });
  return event.id;
}

export type CodInput = {
  shipmentId: string;
  amount: number;
  method: PaymentMethod;
  receiptNo?: string | null;
  courierId?: string | null;
  userId?: string | null;
};

async function recordCodTx(tx: Tx, p: CodInput, collectedAt?: Date): Promise<void> {
  if (p.amount <= 0) throw new ActionError("invalidAmount");
  if (p.method === "CASH_RECEIPT" && !p.receiptNo) throw new ActionError("receiptRequired");
  await lockShipment(tx, p.shipmentId);
  const s = await tx.shipment.findUnique({ where: { id: p.shipmentId }, include: { codPayments: { select: { amount: true } } } });
  if (!s) throw new ActionError("notFound");
  const err = checkCodPayment({ status: s.status, codAmount: s.codAmount, paid: s.codPayments.reduce((a, x) => a + x.amount, 0), amount: p.amount });
  if (err) throw new ActionError(err);
  await tx.codPayment.create({
    data: {
      shipmentId: p.shipmentId,
      amount: p.amount,
      method: p.method,
      receiptNo: p.receiptNo || null,
      courierId: p.courierId ?? s.courierId,
      recordedById: p.userId ?? null,
      collectedAt,
    },
  });
}

/** Runs a transaction; an ActionError rolls it back and becomes the returned error key. */
export async function run(fn: (tx: Tx) => Promise<void>, options?: { timeout?: number }): Promise<string | null> {
  try {
    await db.$transaction(fn, options);
    return null;
  } catch (e) {
    if (e instanceof ActionError) return e.code;
    throw e;
  }
}

/** The only way to change a shipment status. Returns an error key (under `errors.`) or null. */
export function changeStatus(c: StatusChange): Promise<string | null> {
  return run(async (tx) => void (await changeStatusTx(tx, c)));
}

export function recordCod(p: CodInput): Promise<string | null> {
  return run((tx) => recordCodTx(tx, p));
}

/**
 * Records an optional COD payment and changes the status atomically (used by the courier app). With `via` the payment is
 * taken after that step, when the COD is due again. `send`: the form it came from, so that it is recorded once.
 */
export function recordCodAndChangeStatus(cod: CodInput | null, c: StatusChange, send?: Send | null): Promise<string | null> {
  return run(async (tx) => keepSend(tx, send, await changeStatusTx(tx, c, cod ? (at) => recordCodTx(tx, cod, at) : undefined)));
}

/**
 * Gives a parcel to a courier (null: to no one), with a line in the order's history. A closed parcel is left alone.
 * Returns null when the parcel does not exist.
 */
/** `seen`: the status and courier the person moving it saw; a parcel that changed since is left alone (`changed`). */
async function moveTx(tx: Tx, id: string, courierId: string | null, userId: string | null, seen?: { status: ShipmentStatus; courierId: string | null }) {
  await lockShipment(tx, id);
  const s = await tx.shipment.findUnique({ where: { id }, select: { trackingNo: true, status: true, courierId: true } });
  if (!s) return null;
  const closed = FINAL_STATUSES.includes(s.status);
  // Already where it should go: nothing to do, whoever moved it.
  const changed = !!seen && s.courierId !== courierId && (seen.status !== s.status || seen.courierId !== s.courierId);
  if (closed || changed || s.courierId === courierId) return { trackingNo: s.trackingNo, closed, changed, moved: false, from: null };
  await tx.shipment.update({ where: { id }, data: { courierId } });
  const change = await readableIds({ courierId: [s.courierId, courierId] }, tx);
  await tx.shipmentChange.create({ data: { shipmentId: id, kind: "DETAILS", data: change, userId } });
  return { trackingNo: s.trackingNo, closed, changed, moved: true, from: s.courierId ? String(change.courierId![0]) : null };
}

/**
 * Saves the planning board: each parcel to the courier it was given there (null: no courier). A parcel whose status or
 * courier changed since the board was opened, or that closed, is left alone and listed in `skipped`.
 */
export async function planCouriers(moves: { id: string; from: string | null; to: string | null; status: ShipmentStatus }[], userId: string): Promise<{ error: string | null; moved: number; skipped: string[] }> {
  const skipped: string[] = [];
  let moved = 0;
  const error = await run(async (tx) => {
    for (const to of new Set(moves.map((m) => m.to))) await checkCourier(tx, to);
    // Always in the same order, so two people saving at once wait for each other instead of deadlocking.
    for (const m of [...moves].sort((a, b) => a.id.localeCompare(b.id))) {
      const r = await moveTx(tx, m.id, m.to, userId, { status: m.status, courierId: m.from });
      if (!r) continue;
      if (r.moved) moved += 1;
      else if (r.closed || r.changed) skipped.push(r.trackingNo);
    }
  }, { timeout: 30_000 });
  return error ? { error, moved: 0, skipped: [] } : { error: null, moved, skipped };
}

/** Gives parcels to a courier (null: takes them off their courier). Returns an error key and the closed parcels left alone. */
export async function assignCourier(ids: string[], courierId: string | null, userId: string | null = null): Promise<{ error: string | null; skipped: string[] }> {
  const skipped: string[] = [];
  const error = await run(async (tx) => {
    await checkCourier(tx, courierId);
    // Always in the same order, so two people assigning at once wait for each other instead of deadlocking.
    for (const id of [...new Set(ids)].sort()) {
      const r = await moveTx(tx, id, courierId, userId);
      if (r?.closed) skipped.push(r.trackingNo);
    }
  });
  return { error, skipped: error ? [] : skipped };
}

/**
 * A warehouse scan: the status step (optional, `via` first) and, only once it went through, the parcel to `courierId`, in one
 * transaction. A closed parcel never changes courier. `movedFrom`: the courier it had, when it moved from one to another.
 */
export async function scanStep(p: { shipmentId: string; to: ShipmentStatus | null; via?: ShipmentStatus; courierId: string | null; userId: string }): Promise<{ error: string | null; moved: boolean; movedFrom: string | null }> {
  let moved = { moved: false, from: null as string | null };
  const error = await run(async (tx) => {
    if (p.to) await changeStatusTx(tx, { shipmentId: p.shipmentId, to: p.to, via: p.via, userId: p.userId });
    if (!p.courierId) return;
    await checkCourier(tx, p.courierId);
    const r = await moveTx(tx, p.shipmentId, p.courierId, p.userId);
    if (!r) throw new ActionError("notFound");
    if (r.closed && !p.to) throw new ActionError("parcelClosed");
    moved = { moved: r.moved, from: r.from };
  });
  return error ? { error, moved: false, movedFrom: null } : { error: null, moved: moved.moved, movedFrom: moved.from };
}

/**
 * Saves the delivery date and courier together and records the changes in the order history. `seen`: what the form showed
 * when it was opened; if someone else moved the order meanwhile, nothing is saved over their change.
 */
export function scheduleShipment(id: string, data: { desiredDate: Date | null; courierId: string | null }, userId: string, seen?: { desiredDate: Date | null; courierId: string | null }): Promise<string | null> {
  return run(async (tx) => {
    const current = await tx.shipment.findUnique({ where: { id }, select: { desiredDate: true, courierId: true } });
    if (!current) throw new ActionError("notFound");
    if (seen && (seen.courierId !== current.courierId || seen.desiredDate?.getTime() !== current.desiredDate?.getTime())) throw new ActionError("scheduleChanged");
    if (dayPassed(data.desiredDate, todayMD(), current.desiredDate)) throw new ActionError("invalidDate");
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
 * and method; a delivered order keeps enough COD, and no payment is raised above the COD. The change is written into the
 * order's history. Returns an error key or null.
 */
export function fixPayment(p: { paymentId: string; next: PaymentValues | null; userId?: string | null }): Promise<string | null> {
  return run(async (tx) => {
    const found = await tx.codPayment.findUnique({ where: { id: p.paymentId }, select: { shipmentId: true, courierId: true } });
    if (!found) throw new ActionError("notFound");
    // Waits for a cash handover in progress, so the handover and its payments always agree.
    await lockShipment(tx, found.shipmentId);
    if (found.courierId) await lockCourier(tx, found.courierId);
    const pay = await tx.codPayment.findUnique({ where: { id: p.paymentId }, include: { shipment: { include: { codPayments: { select: { id: true, amount: true } } } } } });
    if (!pay) throw new ActionError("notFound");
    const current: PaymentValues = { amount: pay.amount, method: pay.method, receiptNo: pay.receiptNo };
    const next = p.next && { ...p.next, receiptNo: p.next.receiptNo || null };
    const paidOthers = pay.shipment.codPayments.filter((x) => x.id !== pay.id).reduce((a, x) => a + x.amount, 0);
    const err = checkPaymentChange({ current, next, handedOver: !!pay.handoverId, confirmed: !!pay.confirmedAt, status: pay.shipment.status, codAmount: pay.shipment.codAmount, paidOthers });
    if (err) throw new ActionError(err);
    if (next && next.amount === current.amount && next.method === current.method && next.receiptNo === current.receiptNo) return;
    await savePayment(tx, pay, next, p.userId);
  });
}

/**
 * The office looked at what the client's sheet or shop says: a change made after pickup is settled (its values become the
 * ones to compare with), and an order whose row is gone is kept. Its updatedAt stays: the order itself did not change.
 */
export async function resolveSheetIssue(id: string): Promise<void> {
  const s = await db.shipment.findUnique({ where: { id }, select: { id: true, sheetIssue: true, sheetPending: true, updatedAt: true } });
  if (s?.sheetIssue === "CHANGED") {
    await db.shipment.update({ where: { id }, data: { sheetIssue: null, sheetInput: s.sheetPending ?? Prisma.DbNull, sheetPending: Prisma.DbNull, updatedAt: s.updatedAt } });
  } else if (s?.sheetIssue === "REMOVED") {
    await db.shipment.update({ where: { id }, data: { sheetIssue: "KEPT", updatedAt: s.updatedAt } });
  }
}

/**
 * Office correction for a status set by mistake: the latest step is marked undone (it stays in the history, crossed out,
 * with who and why) and the order goes back to the step before. The only status change outside changeStatus().
 * `eventId` is the step the office saw; if another step came meanwhile nothing is undone. Undoing a delivery deletes the
 * payments taken with it, unless the office already received that cash; undoing a lost parcel cancels its compensation, because
 * the COD can be owed to the client again; undoing a postponement clears its date.
 */
export function undoLastStatus(u: UndoInput): Promise<string | null> {
  return run((tx) => undoTx(tx, u));
}

type UndoInput = { shipmentId: string; eventId: string | null; reason: string | null; userId?: string | null };

async function undoTx(tx: Tx, u: UndoInput): Promise<void> {
  const reason = u.reason?.trim();
  if (!reason) throw new ActionError("undoReasonRequired");
  await lockShipment(tx, u.shipmentId);
  const s = await tx.shipment.findUnique({ where: { id: u.shipmentId }, include: { events: true } });
  if (!s) throw new ActionError("notFound");
  const target = undoTarget(s.events, s.status);
  if (!target) throw new ActionError("nothingToUndo");
  if (target.event.id !== u.eventId) throw new ActionError("stepChanged");
  if (target.event.toStatus === "DELIVERED") {
    const found = deliveryPayments(target.event, await tx.codPayment.findMany({ where: { shipmentId: s.id } }));
    for (const courierId of [...new Set(found.map((p) => p.courierId).filter((c): c is string => !!c))].sort()) await lockCourier(tx, courierId);
    // Read again under the couriers' locks: cash received meanwhile stays.
    const payments = deliveryPayments(target.event, await tx.codPayment.findMany({ where: { id: { in: found.map((p) => p.id) } } }));
    for (const p of payments) await savePayment(tx, p, null, u.userId);
  }
  if (target.event.toStatus === "LOST") {
    // Locked first: a colleague may be writing the compensation right now.
    await lockClient(tx, s.clientId);
    const paid = await tx.clientEntry.findFirst({ where: { shipmentId: s.id, kind: "COMPENSATION", reversalOfId: null, reversedBy: null } });
    if (paid) await reverseEntry(tx, paid, { note: reason === LATE_UNDO_REASON ? null : reason, userId: u.userId ?? null });
  }
  await tx.statusEvent.update({ where: { id: target.event.id }, data: { undoneAt: new Date(), undoneById: u.userId ?? null, undoReason: reason } });
  await tx.shipment.update({
    where: { id: s.id },
    data: {
      status: target.back,
      statusReason: target.reason,
      deliveredAt: target.event.toStatus === "DELIVERED" ? null : undefined,
      desiredDate: target.event.toStatus === "POSTPONED" ? null : undefined,
      sheetNeedsSync: s.source === "SHEET" ? true : undefined,
      ...shopPush(s),
    },
  });
}

/**
 * The office decides about what a driver did to a parcel that had changed before it arrived (LateStep): the step `id` and the
 * ones that driver made there before it. OFFICE: the parcel stays as it is. DRIVER: what was done to the parcel since is undone
 * and the driver's steps are recorded as they made them, with their time, the money they took and the parcel on their name.
 * Returns an error key or null.
 */
export function settleLateStep(d: { id: string; decision: LateDecision; userId: string }): Promise<string | null> {
  return run(async (tx) => {
    const step = await tx.lateStep.findUnique({ where: { id: d.id } });
    if (!step) throw new ActionError("notFound");
    await lockShipment(tx, step.shipmentId);
    const steps = await tx.lateStep.findMany({ where: { shipmentId: step.shipmentId, userId: step.userId, decision: null, madeAt: { lte: step.madeAt } }, orderBy: { madeAt: "asc" } });
    if (!steps.some((s) => s.id === d.id)) throw new ActionError("lateDecided");
    await tx.lateStep.updateMany({ where: { id: { in: steps.map((s) => s.id) } }, data: { decision: d.decision, decidedAt: new Date(), decidedById: d.userId } });
    if (d.decision === "DRIVER") for (const s of steps) await recordLateTx(tx, s, d.userId);
  });
}

async function recordLateTx(tx: Tx, step: LateStep, officeId: string): Promise<void> {
  const id = step.shipmentId;
  const load = () => tx.shipment.findUniqueOrThrow({ where: { id }, include: { events: true, codPayments: { select: { amount: true } } } });
  let s = await load();
  // Back to what the driver had on the screen, if the parcel was ever there.
  if (s.events.some((e) => !e.undoneAt && e.toStatus === step.seenStatus)) {
    while (s.status !== step.seenStatus) {
      const target = undoTarget(s.events, s.status);
      if (!target) throw new ActionError("lateNoFit");
      await undoTx(tx, { shipmentId: id, eventId: target.event.id, reason: LATE_UNDO_REASON, userId: officeId });
      s = await load();
    }
  }
  const via = TRANSITIONS[s.status].includes(step.toStatus) ? undefined : "OUT_FOR_DELIVERY";
  if (via && !(TRANSITIONS[s.status].includes(via) && TRANSITIONS[via].includes(step.toStatus))) throw new ActionError("lateNoFit");
  if (s.courierId !== step.userId) await moveTx(tx, id, step.userId, officeId);
  let cod: CodInput | null = null;
  if (step.toStatus === "DELIVERED") {
    // What the driver collected is what there was to collect. A payment already on the parcel may be the same money: the
    // office corrects that one first.
    const paid = s.codPayments.reduce((a, p) => a + p.amount, 0);
    const codAmount = step.codAmount ?? 0;
    if (s.codAmount - paid !== codAmount) {
      if (paid > 0) throw new ActionError("latePaid");
      await tx.shipment.update({ where: { id }, data: { codAmount } });
      await tx.shipmentChange.create({ data: { shipmentId: id, kind: "DETAILS", data: { codAmount: [s.codAmount, codAmount] }, userId: officeId } });
    }
    if (step.codAmount && step.codMethod) cod = { shipmentId: id, amount: step.codAmount, method: step.codMethod, receiptNo: step.receiptNo, courierId: step.userId, userId: step.userId };
  }
  const { reason, note, newDate, receivedBy, photoPath, signaturePath, madeAt } = step;
  await changeStatusTx(tx, { shipmentId: id, to: step.toStatus, via, userId: step.userId, reason, note, newDate, receivedBy, photoPath, signaturePath, madeAt, arrivedAt: step.createdAt }, cod ? (at) => recordCodTx(tx, cod, at) : undefined);
}
