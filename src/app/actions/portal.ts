"use server";

import { revalidatePath } from "next/cache";
import type { Client, Shipment, ShipmentType } from "@prisma/client";
import { requireClient } from "@/lib/auth";
import { todayMD } from "@/lib/dates";
import { db } from "@/lib/db";
import { date, int, str } from "@/lib/form";
import { answerOnce, readSend, type Send } from "@/lib/formSend";
import { parseKg, parseMDL } from "@/lib/money";
import { canChange, canSetBackupPhone, checkOrder, CLIENT_CAN_CHANGE, looksLikePhone, orderInput, type PortalOrder } from "@/lib/portal";
import { ActionError, changeStatus, createShipment, setBackupPhone, updateShipment } from "@/lib/shipments";
import { normalizePhone } from "@/lib/text";
import type { FormState } from "@/components/ActionForm";

function parseOrder(form: FormData): PortalOrder | string {
  const weightGrams = parseKg(str(form, "weightKg") ?? "");
  if (weightGrams === null) return "invalidWeight";
  const codAmount = parseMDL(str(form, "codAmount") ?? "", Infinity);
  if (codAmount === null) return "invalidAmount";
  const desiredDate = date(form, "desiredDate");
  if (!desiredDate && str(form, "desiredDate")) return "invalidDate";
  return {
    senderAddress: str(form, "senderAddress"),
    recipientName: str(form, "recipientName") ?? "",
    recipientPhone: normalizePhone(str(form, "recipientPhone") ?? ""),
    backupPhone: str(form, "backupPhone") && normalizePhone(str(form, "backupPhone")!),
    recipientAddress: str(form, "recipientAddress") ?? "",
    recipientLocality: str(form, "recipientLocality"),
    weightGrams,
    pieces: int(form, "pieces", 1),
    type: (str(form, "type") ?? "PARCEL") as ShipmentType,
    contents: str(form, "contents"),
    codAmount,
    desiredDate,
    notes: str(form, "notes"),
  };
}

/** What a client types in an order. */
const ORDER_FIELDS = [
  "senderAddress", "recipientName", "recipientPhone", "backupPhone", "recipientAddress", "recipientLocality",
  "weightKg", "pieces", "type", "contents", "codAmount", "desiredDate", "notes",
] as const;

/** Saves a client's new order, or changes to one the courier has not picked up yet. */
export async function saveOrder(_: FormState, form: FormData): Promise<FormState> {
  const { user, client } = await requireClient();
  const created = (s: { id: string; trackingNo: string }): FormState => ({ nextPath: str(form, "next") === "new" ? `/portal/new?created=${s.trackingNo}` : `/portal/orders/${s.id}?created=1` });
  const send = str(form, "id") ? null : readSend(form, user.id, ORDER_FIELDS);
  return answerOnce(send, () => writeOrder(user.id, client, form, send, created), async (ref, same) => {
    const s = await db.shipment.findUniqueOrThrow({ where: { id: ref }, select: { id: true, trackingNo: true, recipientName: true } });
    return same ? created(s) : { error: "orderAlreadySent", details: [`${s.trackingNo}, ${s.recipientName}`] };
  });
}

async function writeOrder(userId: string, client: Client, form: FormData, send: Send | null, created: (s: Shipment) => FormState): Promise<FormState> {
  const order = parseOrder(form);
  if (typeof order === "string") return { error: order };
  if (!order.senderAddress && !client.address) return { error: "requiredFields" };
  const id = str(form, "id");
  try {
    if (!id) {
      const err = checkOrder(order, todayMD());
      if (err) return { error: err };
      return created(await createShipment(orderInput(client.id, order, null), { userId, source: "PORTAL", send }));
    }
    const own = await ownOrder(id, client.id);
    if (!own) return { error: "notFound" };
    if (!canChange(own.status)) return { error: "tooLateToChange" };
    // The order's `updatedAt` as the client saw it: changes made meanwhile are not overwritten.
    const version = str(form, "version") ? int(form, "version") : null;
    await updateShipment(
      id,
      (current) => {
        if (current.clientId !== client.id) throw new ActionError("notFound");
        if (!canChange(current.status)) throw new ActionError("tooLateToChange");
        const err = checkOrder(order, todayMD(), current.desiredDate);
        if (err) throw new ActionError(err);
        return orderInput(client.id, order, current);
      },
      userId,
      version,
    );
    return { nextPath: `/portal/orders/${id}` };
  } catch (e) {
    if (e instanceof ActionError) return { error: e.code };
    throw e;
  }
}

/** Sets or clears the recipient's backup phone, also after pickup, while the parcel is on its way. */
export async function saveBackupPhone(_: FormState, form: FormData): Promise<FormState> {
  const { user, client } = await requireClient();
  const id = str(form, "id");
  if (!id) return { error: "notFound" };
  const raw = str(form, "backupPhone");
  const phone = raw && normalizePhone(raw);
  if (phone && !looksLikePhone(phone)) return { error: "invalidPhone" };
  try {
    await setBackupPhone({ shipmentId: id, clientId: client.id, phone, userId: user.id, allowed: canSetBackupPhone });
  } catch (e) {
    if (e instanceof ActionError) return { error: e.code };
    throw e;
  }
  revalidatePath(`/portal/orders/${id}`);
  return { ok: true };
}

/** Cancels a client's order that the courier has not picked up yet. */
export async function cancelOrder(_: FormState, form: FormData): Promise<FormState> {
  const { user, client } = await requireClient();
  const id = str(form, "id");
  if (!id || !(await ownOrder(id, client.id))) return { error: "notFound" };
  const error = await changeStatus({ shipmentId: id, to: "CANCELLED", userId: user.id, onlyFrom: CLIENT_CAN_CHANGE });
  revalidatePath(`/portal/orders/${id}`);
  return error ? { error } : { ok: true };
}

const ownOrder = (id: string, clientId: string) => db.shipment.findFirst({ where: { id, clientId }, select: { id: true, status: true } });
