"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import type { FeeMode, PaymentMethod, ShipmentStatus, ShipmentType } from "@prisma/client";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { dayPassed, todayMD } from "@/lib/dates";
import { db } from "@/lib/db";
import { date, int, str } from "@/lib/form";
import { parseKg, parseMDL } from "@/lib/money";
import { ActionError, assignCourier, changeStatus, createShipment, fixPayment, recordCod, resolveSheetIssue, scheduleShipment, settleLateStep, undoLastStatus, updateShipment, type ShipmentInput } from "@/lib/shipments";
import { bulkOutcome, byReason, pickedCourier } from "@/lib/bulk";
import { looksLikePhone, MAX } from "@/lib/portal";
import { STATUSES } from "@/lib/status";
import { normalizePhone } from "@/lib/text";
import type { FormState } from "@/components/ActionForm";

/** A form result that can also list the parcels it could not change (tracking numbers). */
type BulkState = FormState & { details?: string[] };

const TEXT_FIELDS = ["senderName", "senderPhone", "senderAddress", "recipientName", "recipientPhone", "backupPhone", "recipientAddress", "recipientLocality", "contents", "notes"];

function parseShipment(form: FormData): ShipmentInput | string {
  const clientId = str(form, "clientId");
  const recipientName = str(form, "recipientName");
  const recipientPhone = str(form, "recipientPhone");
  const recipientAddress = str(form, "recipientAddress");
  if (!clientId || !recipientName || !recipientPhone || !recipientAddress) return "requiredFields";
  if (TEXT_FIELDS.some((f) => (str(form, f)?.length ?? 0) > MAX.text)) return "textTooLong";
  const phone = normalizePhone(recipientPhone);
  const backupPhone = str(form, "backupPhone") && normalizePhone(str(form, "backupPhone")!);
  if (!looksLikePhone(phone) || (backupPhone && !looksLikePhone(backupPhone))) return "invalidPhone";
  const weightGrams = parseKg(str(form, "weightKg") ?? "");
  if (weightGrams === null) return "invalidWeight";
  if (weightGrams > MAX.weight) return "weightTooHigh";
  const codAmount = parseMDL(str(form, "codAmount") ?? "", Infinity);
  if (codAmount === null) return "invalidAmount";
  if (codAmount > MAX.cod) return "codTooHigh";
  const feeRaw = str(form, "feeOverride");
  const feeOverride = feeRaw === null ? null : parseMDL(feeRaw, Infinity);
  if (feeRaw !== null && feeOverride === null) return "invalidAmount";
  if (feeOverride !== null && feeOverride > MAX.fee) return "feeTooHigh";
  const pieces = int(form, "pieces", 1);
  if (pieces < 1 || pieces > MAX.pieces) return "invalidPieces";
  const desiredDate = date(form, "desiredDate");
  if (!desiredDate && str(form, "desiredDate")) return "invalidDate";
  return {
    clientId,
    senderName: str(form, "senderName"),
    senderPhone: str(form, "senderPhone") && normalizePhone(str(form, "senderPhone")!),
    senderAddress: str(form, "senderAddress"),
    recipientName,
    recipientPhone: phone,
    backupPhone,
    recipientAddress,
    recipientLocality: str(form, "recipientLocality"),
    zoneId: str(form, "zoneId"),
    weightGrams,
    pieces,
    type: (str(form, "type") ?? "PARCEL") as ShipmentType,
    contents: str(form, "contents"),
    codAmount,
    feeOverride,
    feeMode: str(form, "feeMode") as FeeMode | null,
    desiredDate,
    notes: str(form, "notes"),
    courierId: str(form, "courierId"),
  };
}

export async function saveShipment(_: FormState, form: FormData): Promise<FormState & { nextPath?: string }> {
  const user = await requireUser(OFFICE_ROLES);
  const input = parseShipment(form);
  if (typeof input === "string") return { error: input };
  const id = str(form, "id");
  // The order's updatedAt (ms) when the form was opened, so a save over someone else's changes is refused.
  const version = str(form, "version") ? int(form, "version", NaN) : null;
  const before = id ? await db.shipment.findUnique({ where: { id }, select: { desiredDate: true } }) : null;
  if (dayPassed(input.desiredDate, todayMD(), before?.desiredDate)) return { error: "invalidDate" };
  let s;
  try {
    s = id ? await updateShipment(id, input, user.id, Number.isFinite(version) ? version : null) : await createShipment(input, { userId: user.id });
  } catch (e) {
    if (e instanceof ActionError) return { error: e.code };
    throw e;
  }
  if (str(form, "next") === "new") {
    const query = new URLSearchParams({ client: input.clientId, created: s.trackingNo });
    return { nextPath: `/shipments/new?${query}` };
  }
  return { nextPath: `/shipments/${s.id}` };
}

export async function changeStatusAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const id = str(form, "id")!;
  const to = str(form, "to") as ShipmentStatus;
  if (!STATUSES.includes(to)) return { error: "invalidTransition" };
  // A lost parcel closes the order for good: the office writes down what happened.
  if (to === "LOST" && !str(form, "note")) return { error: "lostNote" };
  const err = await changeStatus({ shipmentId: id, to, reason: str(form, "reason"), note: str(form, "note"), newDate: date(form, "newDate"), userId: user.id });
  if (err) return { error: err };
  revalidatePath(`/shipments/${id}`);
  revalidatePath("/");
  return { ok: true };
}

export async function recordCodAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const id = str(form, "id")!;
  const amount = parseMDL(str(form, "amount"));
  if (amount === null) return { error: "invalidAmount" };
  const err = await recordCod({
    shipmentId: id,
    amount,
    method: str(form, "method") as PaymentMethod,
    receiptNo: str(form, "receiptNo"),
    userId: user.id,
  });
  if (err) return { error: err };
  revalidatePath(`/shipments/${id}`);
  return { ok: true };
}

export async function assignCourierAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const id = str(form, "id");
  if (!id) return { error: "notFound" };
  const raw = str(form, "courierId");
  const courierId = raw === "none" ? null : raw;
  if (form.has("desiredDate")) {
    const desiredDate = date(form, "desiredDate");
    if (!desiredDate && str(form, "desiredDate")) return { error: "invalidDate" };
    const seen = form.has("seenDate") ? { courierId: str(form, "seenCourier"), desiredDate: date(form, "seenDate") } : undefined;
    const error = await scheduleShipment(id, { courierId, desiredDate }, user.id, seen);
    if (error) return { error };
    revalidatePath(`/shipments/${id}`);
    revalidatePath("/");
    return { ok: true };
  }
  const r = await assignCourier([id], courierId, user.id);
  if (r.error) return { error: r.error };
  if (r.skipped.length) return { error: "parcelClosed" };
  revalidatePath(`/shipments/${id}`);
  revalidatePath("/");
  return { ok: true };
}

/** A line per reason, so the office knows what to do about each: "Record the COD payment first. CN-1, CN-2". */
async function reasons(failures: { no: string; why: string }[]): Promise<string[]> {
  const te = await getTranslations("errors");
  return byReason(failures).map(([why, list]) => `${te(why)} ${list.join(", ")}`);
}

/** Courier (`courierId`: a courier, "none" to take them off their courier) or status for the parcels ticked in the list. */
export async function bulkAction(_: FormState, form: FormData): Promise<BulkState> {
  const user = await requireUser(OFFICE_ROLES);
  const ids = [...new Set(form.getAll("ids").map(String))];
  if (ids.length === 0) return { error: "nothingSelected" };
  const op = str(form, "op");
  if (op === "courier") {
    const courierId = pickedCourier(str(form, "courierId"));
    if (courierId === undefined) return { error: "chooseCourier" };
    const r = await assignCourier(ids, courierId, user.id);
    if (r.error) return { error: r.error };
    revalidatePath("/shipments");
    revalidatePath("/");
    return bulkOutcome(await reasons(r.skipped.map((no) => ({ no, why: "parcelClosed" }))), r.skipped.length, ids.length);
  }
  if (op === "status") {
    const to = str(form, "to") as ShipmentStatus;
    // Losing a parcel closes it for good and asks for a note: only on the order's own page.
    if (!STATUSES.includes(to) || to === "LOST") return { error: "invalidTransition" };
    const rows = await db.shipment.findMany({ where: { id: { in: ids } }, select: { id: true, trackingNo: true, status: true }, orderBy: { trackingNo: "asc" } });
    const failed: { no: string; why: string }[] = [];
    for (const s of rows) {
      if (s.status === to) continue; // already there: nothing to do, not a failure
      const err = await changeStatus({ shipmentId: s.id, to, reason: str(form, "reason"), newDate: date(form, "newDate"), userId: user.id });
      if (err && err !== "sameStatus") failed.push({ no: s.trackingNo, why: err });
    }
    revalidatePath("/shipments");
    revalidatePath("/");
    return bulkOutcome(await reasons(failed), failed.length, ids.length);
  }
  return { error: "invalidTransition" };
}

const METHODS: PaymentMethod[] = ["CASH_RECEIPT", "CASH_NO_RECEIPT", "CARD", "TRANSFER"];

/** Corrects a COD payment (`op=save`) or deletes it (`op=delete`). Office only. */
export async function fixPaymentAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const id = str(form, "id")!;
  let next = null;
  if (str(form, "op") !== "delete") {
    const amount = parseMDL(str(form, "amount") ?? "");
    if (amount === null) return { error: "invalidAmount" };
    const method = str(form, "method") as PaymentMethod;
    if (!METHODS.includes(method)) return { error: "methodRequired" };
    next = { amount, method, receiptNo: str(form, "receiptNo") };
  }
  const err = await fixPayment({ paymentId: str(form, "paymentId")!, next, userId: user.id });
  if (err) return { error: err };
  revalidatePath(`/shipments/${id}`);
  revalidatePath("/");
  revalidatePath("/cod");
  return { ok: true };
}

/** Undoes the order's latest status step, with a reason. Office only. */
/** The office settled what the client's sheet says about this order. */
export async function resolveSheetAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(OFFICE_ROLES);
  const id = str(form, "id");
  if (!id) return { error: "notFound" };
  await resolveSheetIssue(id);
  revalidatePath(`/shipments/${id}`);
  revalidatePath("/");
  return { ok: true };
}

/** Which version of the parcel stays: what a driver did without signal, or what the office did meanwhile. */
export async function settleLateStepAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const err = await settleLateStep({ id: str(form, "id") ?? "", decision: str(form, "decision") === "DRIVER" ? "DRIVER" : "OFFICE", userId: user.id });
  // Settled meanwhile by a colleague, or not possible: the page shows how the parcel is now.
  revalidatePath("/", "layout");
  return err ? { error: err } : { ok: true };
}

export async function undoStatusAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const id = str(form, "id")!;
  const err = await undoLastStatus({ shipmentId: id, eventId: str(form, "eventId"), reason: str(form, "reason"), userId: user.id });
  if (err) return { error: err };
  revalidatePath(`/shipments/${id}`);
  revalidatePath("/");
  revalidatePath("/cod");
  return { ok: true };
}
