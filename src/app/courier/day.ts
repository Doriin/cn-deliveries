import { cache } from "react";
import type { KeptPage } from "@/components/courier/keptPages";
import { courierTabs, loadCourierDay } from "@/lib/courierDay";
import { loadChecking } from "@/lib/lateSteps";

/**
 * The courier's day, loaded once per request: the tab bar counts it and the screen shows it. A parcel the office is checking is
 * on none of the lists. `rendered` tells the phone which of its own steps this already knows about (`src/lib/unsent.ts`).
 */
export const getDay = cache(async (courierId: string) => {
  const rendered = Date.now();
  const [day, checking] = await Promise.all([loadCourierDay(courierId), loadChecking(courierId)]);
  const waiting = new Set(checking.map((c) => c.id));
  return { ...day, ...courierTabs(day.stops.filter((s) => !waiting.has(s.id)), day.routeOrder), checking, rendered };
});

const hash = (v: unknown) => {
  let h = 5381;
  for (const c of JSON.stringify(v)) h = (h * 33 + c.codePointAt(0)!) >>> 0;
  return h.toString(36);
};

/** The screens to keep on the phone for the day without signal: the tabs, each parcel and each client on the way. */
export function pagesToKeep(day: Awaited<ReturnType<typeof getDay>>, locale: string): KeptPage[] {
  // After an update of the app the screens name other files.
  const base = `${process.env.BUILD_STAMP}.${locale}`;
  const { rendered: _, ...all } = day;
  const tabs = ["/courier/offline", "/courier", "/courier/cash", "/courier/pickups", "/courier/depot", "/courier/fuel"];
  return [
    ...tabs.map((path) => ({ path, stamp: path === "/courier/offline" ? base : `${base}.${hash(all)}` })),
    ...day.stops.map((s) => ({ path: `/courier/s/${s.id}`, stamp: `${base}.${hash(s)}` })),
    ...day.pickups.map((c) => ({ path: `/courier/pickups/${c.key}`, stamp: `${base}.${hash(c)}` })),
  ];
}
