import { db } from "./db";
import { dayBounds, todayMD } from "./dates";
import { recipientFields, type RecipientField } from "./recipientChange";

/** What was changed today without the office, shown to it on the homepage: parcels a courier took over from another, deliveries changed by their recipient. */

export type TakenParcel = { shipmentId: string; trackingNo: string; from: string; to: string; at: Date };

type Change = { shipmentId: string; data: unknown; createdAt: Date; shipment: { trackingNo: string } };

/** A courier's change of the courier field (`{ courierId: [before, after] }`, names) that had someone before. */
export function takenFromOthers(changes: Change[]): TakenParcel[] {
  return changes.flatMap((c) => {
    const pair = (c.data as { courierId?: unknown } | null)?.courierId;
    if (!Array.isArray(pair) || typeof pair[0] !== "string" || !pair[0] || typeof pair[1] !== "string") return [];
    return [{ shipmentId: c.shipmentId, trackingNo: c.shipment.trackingNo, from: pair[0], to: pair[1], at: c.createdAt }];
  });
}

export async function loadTakenToday(): Promise<TakenParcel[]> {
  const { start } = dayBounds(todayMD());
  const changes = await db.shipmentChange.findMany({
    where: { kind: "DETAILS", createdAt: { gte: start }, user: { role: "COURIER" } },
    select: { shipmentId: true, data: true, createdAt: true, shipment: { select: { trackingNo: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return takenFromOthers(changes);
}

export type RecipientChanged = { shipmentId: string; trackingNo: string; who: string; fields: RecipientField[] };

/** Deliveries their recipients changed today, one row per parcel, the latest first. */
export async function loadRecipientChanges(): Promise<RecipientChanged[]> {
  const { start } = dayBounds(todayMD());
  const parcels = await db.shipment.findMany({
    where: { changes: { some: { kind: "RECIPIENT", createdAt: { gte: start } } } },
    select: { id: true, trackingNo: true, recipientName: true, changes: { where: { kind: "RECIPIENT", createdAt: { gte: start } }, orderBy: { createdAt: "desc" }, select: { data: true, createdAt: true } } },
    take: 50,
  });
  return parcels
    .sort((a, b) => b.changes[0]!.createdAt.getTime() - a.changes[0]!.createdAt.getTime())
    .map((s) => ({ shipmentId: s.id, trackingNo: s.trackingNo, who: s.recipientName, fields: recipientFields(s.changes) }));
}
