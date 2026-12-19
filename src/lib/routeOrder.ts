import { calendarDate } from "./dates";
import { normalizeLocality } from "./text";

/**
 * The order in which a courier goes through the stops of a day: by locality, street and house number,
 * unless the office moved them (Foaie de parcurs). The courier app and the printed sheet use the same order.
 */

export type RouteStop = { id: string; address: string | null; locality: string | null };

const collator = new Intl.Collator("ro", { numeric: true, sensitivity: "base" });
const STREET = /^(strada|stradela|str-la|str|bulevardul|bd-ul|bdul|bd|bul|blvd|soseaua|sos|aleea|al|ulita|улица|ул|бульвар|бул|б-р|проспект|просп|пр-т|пр|переулок|пер)(\.\s*|\s+)/u;

/** "bd. Moscova 77" → "moscova 77": streets are looked up by their name. */
export function streetKey(address: string | null): string {
  return (address ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(STREET, "")
    .replace(/\s+/g, " ");
}

const placeKey = (locality: string | null) => normalizeLocality(locality ?? "");
/** Same locality, whatever its diacritics or capitals. */
export const samePlace = (a: string | null, b: string | null) => placeKey(a) === placeKey(b);

export function byAddress(a: RouteStop, b: RouteStop): number {
  const [pa, pb] = [placeKey(a.locality), placeKey(b.locality)];
  // Stops with no locality go last.
  if (!pa !== !pb) return pa ? -1 : 1;
  return collator.compare(pa, pb) || collator.compare(streetKey(a.address), streetKey(b.address)) || a.id.localeCompare(b.id);
}

/** Puts the stops in working order. `saved` is the office's order; stops it does not know go after the last one from their locality. */
export function arrangeStops<T extends RouteStop>(stops: T[], saved: readonly string[] = []): T[] {
  const at = new Map(saved.map((id, i) => [id, i]));
  const placed = stops.filter((s) => at.has(s.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  for (const s of stops.filter((s) => !at.has(s.id)).sort(byAddress)) {
    const last = placed.findLastIndex((p) => samePlace(p.locality, s.locality));
    placed.splice(last < 0 ? placed.length : last + 1, 0, s);
  }
  return placed;
}

/** Neighbouring stops from the same locality, under one heading. */
export function groupByPlace<T extends { locality: string | null }>(stops: T[]): { locality: string | null; stops: T[] }[] {
  const groups: { locality: string | null; stops: T[] }[] = [];
  for (const s of stops) {
    const last = groups.at(-1);
    if (last && samePlace(last.locality, s.locality)) last.stops.push(s);
    else groups.push({ locality: s.locality, stops: [s] });
  }
  return groups;
}

/** The office's order for a day, by courier. */
export async function loadRouteOrders(day: string, courierId?: string): Promise<Map<string, string[]>> {
  const { db } = await import("./db");
  const rows = await db.routeOrder.findMany({ where: { day: calendarDate(day), courierId }, select: { courierId: true, stops: true } });
  return new Map(rows.map((r) => [r.courierId, r.stops]));
}
