"use server";

import { revalidatePath } from "next/cache";
import type { PaymentMethod, ShipmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser, COURIER_APP_ROLES, OFFICE_ROLES } from "@/lib/auth";
import { receiveCash } from "@/lib/cash";
import { date, int, str } from "@/lib/form";
import { answerOnce, readSend, type Send } from "@/lib/formSend";
import { parseMDL } from "@/lib/money";
import { batchTarget, checkCod, courierSteps, isBatch, parseQuery, validateProof } from "@/lib/courier";
import { findOwnParcels } from "@/lib/courierDay";
import { FINAL_STATUSES } from "@/lib/status";
import { ActionError, changeStatus, recordCodAndChangeStatus, run } from "@/lib/shipments";
import { deleteFiles, saveDataUrl, saveImageFile } from "@/lib/uploads";
import type { FormState } from "@/components/ActionForm";

const METHODS: PaymentMethod[] = ["CASH_RECEIPT", "CASH_NO_RECEIPT", "CARD", "TRANSFER"];

/**
 * One step for one parcel. On success the app goes back to the list it came from and refreshes it there, so nothing is
 * revalidated here: the parcel's own screen must not change under the courier before they leave it.
 */
export async function courierUpdate(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(COURIER_APP_ROLES);
  const send = readSend(form, user.id, ["id", "to", "reason", "note", "newDate", "receivedBy", "codAmount", "codMethod", "receiptNo"]);
  return answerOnce(send, () => saveStep(user.id, form, send));
}

async function saveStep(userId: string, form: FormData, send: Send | null): Promise<FormState> {
  const id = str(form, "id")!;
  const to = str(form, "to") as ShipmentStatus;
  const s = await db.shipment.findUnique({ where: { id }, include: { codPayments: true } });
  if (!s) return { error: "notFound" };
  if (s.courierId !== userId) return { error: "notYourParcel" };
  const steps = courierSteps(s.status, to);
  if (!steps) return { error: "invalidTransition" };

  const receivedBy = str(form, "receivedBy");
  const photo = form.get("photo");
  const signature = form.get("signature");
  const hasPhoto = !!photo && typeof photo !== "string" && photo.size > 0;
  const hasSignature = typeof signature === "string" && signature.startsWith("data:");
  const proofErr = validateProof({ to, receivedBy, hasPhoto, hasSignature });
  if (proofErr) return { error: proofErr };

  // COD is collected together with the delivery, exactly the amount the courier saw on the screen.
  let cod = null;
  if (to === "DELIVERED") {
    const due = Math.max(0, s.codAmount - s.codPayments.reduce((a, p) => a + p.amount, 0));
    const amount = due > 0 ? parseMDL(str(form, "codAmount") ?? "") : null;
    const codErr = checkCod({ due, seen: int(form, "codSeen", NaN), amount });
    if (codErr) return { error: codErr };
    if (due > 0) {
      const method = str(form, "codMethod") as PaymentMethod;
      if (!METHODS.includes(method)) return { error: "methodRequired" };
      cod = { shipmentId: id, amount: amount!, method, receiptNo: str(form, "receiptNo"), courierId: userId, userId };
    }
  }

  let photoPath: string | null = null;
  let signaturePath: string | null = null;
  try {
    photoPath = await saveImageFile(photo, s.trackingNo);
    signaturePath = await saveDataUrl(signature, `${s.trackingNo}-sign`);
  } catch {
    return { error: "invalidFile" };
  }

  const err = await recordCodAndChangeStatus(cod, {
    shipmentId: id,
    via: steps.length > 1 ? steps[0] : undefined,
    to,
    reason: str(form, "reason"),
    note: str(form, "note"),
    newDate: date(form, "newDate"),
    userId,
    receivedBy,
    photoPath,
    signaturePath,
    onlyFrom: [s.status],
  }, send);
  if (!err) return { ok: true };
  // Nothing refers to the files of a step that was not saved.
  await deleteFiles([photoPath, signaturePath].filter((p): p is string => !!p));
  return { error: err };
}

export type BatchState = FormState & { changed?: boolean };

/**
 * Several parcels in one tap: everything from a client, loading the van, unloading it. Only the parcels that were on the
 * screen are touched, each with the step its own status asks for; one that changed meanwhile is left alone and reported.
 * At the warehouse the screen stays and is refreshed with the answer; a client visit ends on the list, which refreshes itself.
 */
export async function courierBatch(_: BatchState, form: FormData): Promise<BatchState> {
  const user = await requireUser(COURIER_APP_ROLES);
  const batch = str(form, "batch");
  const ids = form.getAll("ids").map(String);
  if (!isBatch(batch) || ids.length === 0) return { error: "nothingSelected" };
  const parcels = await db.shipment.findMany({ where: { id: { in: ids }, courierId: user.id }, select: { id: true, status: true } });
  let saved = 0;
  for (const p of parcels) {
    const to = batchTarget(batch, p.status);
    // A return taken along keeps its status.
    if (to === p.status) saved += 1;
    else if (to && !(await changeStatus({ shipmentId: p.id, to, userId: user.id, onlyFrom: [p.status] }))) saved += 1;
  }
  if (batch !== "visit") revalidatePath("/courier", "layout");
  return { ok: true, changed: saved < ids.length };
}

/**
 * A courier takes a parcel that is not theirs (e.g. scanned at a client). `from` is the courier it was with on the screen:
 * if it moved meanwhile nothing is taken. The change goes into the order's history. With `pickUp` a parcel still at its
 * sender is also picked up, in the same tap.
 */
export async function claimShipment(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(COURIER_APP_ROLES);
  const id = str(form, "id") ?? "";
  const from = str(form, "from");
  const err = await run(async (tx) => {
    const s = await tx.shipment.findUnique({ where: { id }, select: { status: true, courierId: true, courier: { select: { name: true } } } });
    if (!s) throw new ActionError("notFound");
    if (FINAL_STATUSES.includes(s.status)) throw new ActionError("parcelClosed");
    if (s.courierId === user.id) return;
    if (s.courierId !== from) throw new ActionError("claimChanged");
    const moved = await tx.shipment.updateMany({ where: { id, courierId: s.courierId }, data: { courierId: user.id } });
    if (!moved.count) throw new ActionError("claimChanged");
    await tx.shipmentChange.create({ data: { shipmentId: id, kind: "DETAILS", data: { courierId: [s.courier?.name ?? null, user.name] }, userId: user.id } });
  });
  const picked = !err && str(form, "pickUp") ? await changeStatus({ shipmentId: id, to: "PICKED_UP", userId: user.id, onlyFrom: ["NEW", "CONFIRMED"] }) : null;
  revalidatePath("/courier", "layout");
  return err || picked ? { error: err ?? picked! } : { ok: true };
}

export type FindState = FormState & { go?: string };

/** The number, last digits, name, phone or street typed on the scan screen: one parcel opens, several are listed. */
export async function findParcel(_: FindState, form: FormData): Promise<FindState> {
  const user = await requireUser(COURIER_APP_ROLES);
  const typed = str(form, "q") ?? "";
  const q = parseQuery(typed);
  if (!q) return { error: "typeSomething" };
  if ("tracking" in q) {
    const s = await db.shipment.findUnique({ where: { trackingNo: q.tracking }, select: { id: true } });
    if (s) return { go: `/courier/s/${s.id}` };
  }
  let found = "tail" in q ? await findOwnParcels(user.id, q) : [];
  // Digits that are no label of theirs may be part of a phone number.
  if (!found.length) found = await findOwnParcels(user.id, { text: typed });
  if (found.length === 1) return { go: `/courier/s/${found[0]!.id}` };
  if (found.length > 1) return { go: `/courier/find?q=${encodeURIComponent(typed)}` };
  return { error: "nothingFound" };
}

/** Office counted the cash the courier handed in; a difference needs a note and a shortage stays with the courier. */
export async function confirmHandover(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  // Nothing typed is not "counted zero".
  const counted = parseMDL(str(form, "counted"));
  const err = await receiveCash({ courierId: str(form, "courierId") ?? "", receivedById: user.id, expected: int(form, "expected", NaN), counted, note: str(form, "note") });
  if (err) return { error: err };
  revalidatePath("/cod");
  revalidatePath("/");
  return { ok: true };
}
