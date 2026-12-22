"use server";

import { revalidatePath } from "next/cache";
import type { ShipmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { extractTracking } from "@/lib/courier";
import { scanStep } from "@/lib/shipments";
import { STATUSES, wasPickedUp } from "@/lib/status";

/**
 * `current`: the parcel's status when the scan failed. `movedFrom`: the courier the parcel had before this scan gave it to
 * another one.
 */
export type ScanResult = {
  ok: boolean;
  trackingNo: string;
  id?: string;
  recipient?: string;
  error?: string;
  skipped?: boolean;
  current?: ShipmentStatus;
  movedFrom?: string;
};

/** Warehouse scan: one scanned code → status change, then the courier, together and only if the step went through. */
export async function scanApply(input: { code: string; to: string; courierId: string }): Promise<ScanResult> {
  const user = await requireUser(OFFICE_ROLES);
  const trackingNo = extractTracking(input.code) ?? input.code.trim().toUpperCase();
  const s = await db.shipment.findUnique({ where: { trackingNo }, include: { events: { select: { toStatus: true, undoneAt: true } } } });
  if (!s) return { ok: false, trackingNo, error: "notFound" };
  const to = STATUSES.includes(input.to as ShipmentStatus) ? (input.to as ShipmentStatus) : null;
  const skipped = to === s.status; // scanned twice: not an error
  const step = to && !skipped ? to : null;
  // A parcel brought in straight from the sender is picked up and at the warehouse in one scan.
  const atSender = s.status === "NEW" || s.status === "CONFIRMED" || (s.status === "ON_HOLD" && !wasPickedUp(s.events));
  const via = step === "AT_WAREHOUSE" && atSender ? "PICKED_UP" : undefined;
  const r = await scanStep({ shipmentId: s.id, to: step, via, courierId: input.courierId || null, userId: user.id });
  revalidatePath("/shipments");
  const base = { trackingNo, id: s.id, recipient: s.recipientName };
  if (r.error) {
    const now = await db.shipment.findUnique({ where: { id: s.id }, select: { status: true } });
    return { ...base, ok: false, error: r.error, current: now?.status ?? s.status };
  }
  return { ...base, ok: true, skipped, movedFrom: r.movedFrom ?? undefined };
}
