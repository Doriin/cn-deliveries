"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { calendarDate, isDay } from "@/lib/dates";
import { FINAL_STATUSES } from "@/lib/status";

/** The office moved a courier's stops for one day. No stops puts them back in address order. Returns false if nothing was saved. */
export async function saveRouteOrder(courierId: string, day: string, stops: string[]): Promise<boolean> {
  await requireUser(OFFICE_ROLES);
  if (!isDay(day) || !Array.isArray(stops)) return false;
  const key = { courierId, day: calendarDate(day) };
  if (stops.length === 0) {
    await db.routeOrder.deleteMany({ where: key });
  } else {
    const open = await db.shipment.findMany({ where: { id: { in: stops.map(String) }, courierId, status: { notIn: FINAL_STATUSES } }, select: { id: true } });
    const ids = new Set(open.map((s) => s.id));
    // A parcel that was closed or moved to another courier meanwhile just drops out.
    const kept = [...new Set(stops)].filter((id) => ids.has(id));
    if (kept.length === 0) return false;
    await db.routeOrder.upsert({ where: { courierId_day: key }, create: { ...key, stops: kept }, update: { stops: kept } });
  }
  revalidatePath("/manifest");
  return true;
}
