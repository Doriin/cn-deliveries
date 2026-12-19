"use server";

import { revalidatePath } from "next/cache";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { db } from "@/lib/db";
import { COURIER_UNDO_REASON, courierCanUndo, undoTarget } from "@/lib/corrections";
import { undoLastStatus } from "@/lib/shipments";

/** The driver takes back the reason they just tapped: the parcel is back where it was, the step stays crossed out in its history. */
export async function courierUndo(id: string): Promise<{ ok?: true; error?: string }> {
  const user = await requireUser(COURIER_APP_ROLES);
  const s = await db.shipment.findUnique({ where: { id }, select: { courierId: true, status: true, events: true } });
  if (!s) return { error: "notFound" };
  if (s.courierId !== user.id) return { error: "notYourParcel" };
  const target = undoTarget(s.events, s.status);
  if (!target || !courierCanUndo(target.event, user.id, new Date())) return { error: "undoTooLate" };
  const err = await undoLastStatus({ shipmentId: id, eventId: target.event.id, reason: COURIER_UNDO_REASON, userId: user.id });
  if (err) return { error: err };
  revalidatePath("/courier", "layout");
  revalidatePath(`/shipments/${id}`);
  return { ok: true };
}
