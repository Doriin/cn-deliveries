import type { Prisma, ShipmentStatus } from "@prisma/client";
import { calendarDate, dayBounds, todayMD } from "./dates";

export type Late = {
  /** `date`: the delivery day passed. `road`: with the courier since an earlier day, never marked delivered or brought back. */
  kind: "date" | "road";
  days: number;
};

/** Waiting for its delivery day. Problems and returns have their own lists, with something else to do about them. */
const WAITING: ShipmentStatus[] = ["NEW", "CONFIRMED", "PICKED_UP", "AT_WAREHOUSE", "POSTPONED"];

const daysBetween = (from: string, to: string) => Math.round((calendarDate(to).getTime() - calendarDate(from).getTime()) / 86_400_000);

/** Whether an open parcel is behind its day. `since`: when it reached its current status; `today`: YYYY-MM-DD in Moldova. */
export function lateness(p: { status: ShipmentStatus; desiredDate: Date | null; since: Date }, today: string): Late | null {
  if (p.status === "OUT_FOR_DELIVERY") {
    // Sent out today: on its way, whatever day it was meant for.
    const days = daysBetween(todayMD(p.since), today);
    return days > 0 ? { kind: "road", days } : null;
  }
  if (!p.desiredDate || !WAITING.includes(p.status)) return null;
  const days = daysBetween(p.desiredDate.toISOString().slice(0, 10), today);
  return days > 0 ? { kind: "date", days } : null;
}

/** The same rule as a query. */
export function lateWhere(today: string): Prisma.ShipmentWhereInput {
  return {
    OR: [
      { status: { in: WAITING }, desiredDate: { lt: calendarDate(today) } },
      { status: "OUT_FOR_DELIVERY", events: { none: { toStatus: "OUT_FOR_DELIVERY", undoneAt: null, createdAt: { gte: dayBounds(today).start } } } },
    ],
  };
}
