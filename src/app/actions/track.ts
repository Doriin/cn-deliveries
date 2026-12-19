"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/device";
import { minutesToWait } from "@/lib/passwords";
import { MAX_CHECKS_PER_IP, MAX_CHECKS_PER_PARCEL, phoneEndMatches, TRACK_WINDOW_MS, trackPath } from "@/lib/trackLink";

export type UnlockState = { error?: "noMatch" | "tooMany"; minutes?: number };

/**
 * Public (no login): opens a parcel's tracking page for someone who knows its number and the recipient's phone ending.
 * An unknown number answers like a wrong ending, so the page does not tell which numbers exist.
 */
export async function unlockTracking(_: UnlockState, form: FormData): Promise<UnlockState> {
  const trackingNo = String(form.get("no") ?? "").trim().toUpperCase().slice(0, 40);
  const typed = String(form.get("digits") ?? "").slice(0, 20);
  const ip = clientIp(await headers());
  const since = new Date(Date.now() - TRACK_WINDOW_MS);
  const select = { createdAt: true } as const;
  const [byParcel, byIp] = await Promise.all([
    db.trackCheck.findMany({ where: { trackingNo, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: MAX_CHECKS_PER_PARCEL, select }),
    db.trackCheck.findMany({ where: { ip, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: MAX_CHECKS_PER_IP, select }),
  ]);
  const now = Date.now();
  const wait = Math.max(minutesToWait(byParcel.map((c) => c.createdAt), MAX_CHECKS_PER_PARCEL, now), minutesToWait(byIp.map((c) => c.createdAt), MAX_CHECKS_PER_IP, now));
  if (wait > 0) return { error: "tooMany", minutes: wait };

  const s = trackingNo ? await db.shipment.findUnique({ where: { trackingNo }, select: { trackingNo: true, trackKey: true, recipientPhone: true, backupPhone: true } }) : null;
  if (s && phoneEndMatches(typed, [s.recipientPhone, s.backupPhone])) {
    await db.trackCheck.deleteMany({ where: { createdAt: { lt: new Date(now - 864e5) } } });
    redirect(trackPath(s));
  }
  await db.trackCheck.create({ data: { trackingNo, ip } });
  return { error: "noMatch" };
}
