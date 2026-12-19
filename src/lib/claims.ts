import { db } from "./db";
import { dayBounds, todayMD } from "./dates";

/** Parcels a courier took over from another courier today: the office sees them on the homepage. */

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
