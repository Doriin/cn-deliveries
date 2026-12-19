import type { ShipmentStatus } from "@prisma/client";
import { normalizeLocality } from "./text";

/**
 * The planning board: which courier takes which parcel on which day. Pure rules; loading is in `planningData.ts`.
 * A parcel belongs to one day of the plan, the day it shows on its courier's list in the app.
 */

export type PlanTask = "pickup" | "delivery" | "return";

/** Parcels that wait for their delivery date; everything else is on today's list. */
const WAITS_FOR_DATE: ShipmentStatus[] = ["NEW", "CONFIRMED", "AT_WAREHOUSE", "POSTPONED"];
/** Blocked parcels are decided by the office one by one, not planned. */
export const NOT_PLANNED: ShipmentStatus[] = ["ON_HOLD"];

/** The day a parcel is on its courier's list: its delivery date, or today when it has none, is late or is already on its way. */
export function planDay(p: { status: ShipmentStatus; desiredDate: string | null; inVan: boolean }, today: string): string {
  if (p.inVan || !WAITS_FOR_DATE.includes(p.status) || !p.desiredDate || p.desiredDate < today) return today;
  return p.desiredDate;
}

export function planTask(status: ShipmentStatus): PlanTask {
  if (status === "NEW" || status === "CONFIRMED") return "pickup";
  return status === "RETURNING" ? "return" : "delivery";
}

/**
 * Whether the board may give the parcel to another courier: it is still with the client or at the warehouse.
 * A return already given to a courier may be in their van, so only one with no courier is planned.
 */
export function isMovable(p: { status: ShipmentStatus; inVan: boolean; courierId: string | null }): boolean {
  if (p.inVan) return false;
  if (p.status === "RETURNING") return !p.courierId;
  return WAITS_FOR_DATE.includes(p.status);
}

/** Where the courier goes for the parcel: deliveries by locality, pickups and returns by client. */
export function placeKey(task: PlanTask, locality: string | null, clientId: string): string {
  if (task === "pickup") return `pick:${clientId}`;
  if (task === "return") return `ret:${clientId}`;
  return `loc:${normalizeLocality(locality ?? "")}`;
}

export type PlanParcel = {
  id: string;
  trackingNo: string;
  status: ShipmentStatus;
  /** The courier it has now, in the database. */
  courierId: string | null;
  task: PlanTask;
  place: string;
  /** Locality, or the client's name for a pickup or a return. */
  placeLabel: string | null;
  name: string;
  address: string;
  weightGrams: number;
  /** bani still to collect */
  codLeft: number;
};

export type PlanGroup = { place: string; task: PlanTask; label: string | null; parcels: PlanParcel[]; weightGrams: number; codLeft: number };

const collator = new Intl.Collator("ro", { numeric: true, sensitivity: "base" });
const TASK_ORDER: PlanTask[] = ["pickup", "delivery", "return"];

/** Parcels under their place: pickups first, then deliveries by locality (no locality last), then returns. */
export function groupByPlace(parcels: PlanParcel[]): PlanGroup[] {
  const groups = new Map<string, PlanGroup>();
  for (const p of parcels) {
    let g = groups.get(p.place);
    if (!g) groups.set(p.place, (g = { place: p.place, task: p.task, label: p.placeLabel, parcels: [], weightGrams: 0, codLeft: 0 }));
    g.parcels.push(p);
    g.weightGrams += p.weightGrams;
    g.codLeft += p.codLeft;
  }
  return [...groups.values()].sort(
    (a, b) => TASK_ORDER.indexOf(a.task) - TASK_ORDER.indexOf(b.task) || Number(!a.label) - Number(!b.label) || collator.compare(a.label ?? "", b.label ?? ""),
  );
}

/** How often each courier went to a place lately: place → courier → visits. */
export type PlaceHistory = Map<string, Map<string, number>>;

export function addVisit(history: PlaceHistory, place: string, courierId: string) {
  let m = history.get(place);
  if (!m) history.set(place, (m = new Map()));
  m.set(courierId, (m.get(courierId) ?? 0) + 1);
}

/** How much more than an even share a courier may get because they know a place. */
const FAIR_SHARE = 1.25;

/**
 * "Împarte automat": gives every place of the parcels with no courier to one working courier, in this order:
 * 1. the courier who already goes to that place that day (same client or same locality: no extra stop);
 * 2. the courier who went there most often lately (a return also counts the pickups from that client), unless they
 *    would get much more than an even share of the day;
 * 3. the courier with the fewest parcels that day.
 * Bigger places are given first, so the counts stay even. `load`: parcels each courier already has that day (also the
 * ones the board cannot move); `assigned`: the movable parcels of the day that already have a courier.
 * Returns parcel id → courier id.
 */
export function proposePlan(i: { parcels: PlanParcel[]; couriers: string[]; load: Map<string, number>; history: PlaceHistory; assigned?: PlanParcel[] }): Map<string, string> {
  const out = new Map<string, string>();
  if (!i.couriers.length) return out;
  const working = new Set(i.couriers);
  const load = new Map(i.couriers.map((id) => [id, i.load.get(id) ?? 0]));
  const today: PlaceHistory = new Map();
  for (const p of i.assigned ?? []) if (p.courierId && working.has(p.courierId)) addVisit(today, p.place, p.courierId);
  const total = [...load.values()].reduce((a, n) => a + n, 0) + i.parcels.length;
  const cap = Math.ceil((total / i.couriers.length) * FAIR_SHARE);
  const most = (seen: Map<string, number> | undefined, fits: (id: string) => boolean) =>
    i.couriers.filter((id) => (seen?.get(id) ?? 0) > 0 && fits(id)).sort((a, b) => seen!.get(b)! - seen!.get(a)!)[0];

  for (const g of groupByPlace(i.parcels).sort((a, b) => b.parcels.length - a.parcels.length)) {
    const size = g.parcels.length;
    const usual = i.history.get(g.place) ?? (g.task === "return" ? i.history.get(g.place.replace(/^ret:/, "pick:")) : undefined);
    const courier =
      most(today.get(g.place), () => true) ??
      most(usual, (id) => load.get(id)! + size <= cap) ??
      i.couriers.reduce((a, b) => (load.get(b)! < load.get(a)! ? b : a));
    for (const p of g.parcels) {
      out.set(p.id, courier);
      addVisit(today, g.place, courier);
    }
    load.set(courier, load.get(courier)! + size);
  }
  return out;
}

/** Courier and day pairs ("id|YYYY-MM-DD") with the courier on leave, for the given days. */
export function daysOff(leaves: { userId: string; start: string; end: string }[], days: string[]): Set<string> {
  const off = new Set<string>();
  for (const l of leaves) for (const d of days) if (d >= l.start && d <= l.end) off.add(`${l.userId}|${d}`);
  return off;
}

/** The changes the board saves: parcels whose courier on the board is not the one they have. */
export function planMoves(parcels: PlanParcel[], board: Record<string, string | null>): { id: string; from: string | null; to: string | null; status: ShipmentStatus }[] {
  return parcels
    .filter((p) => p.id in board && board[p.id] !== p.courierId)
    .map((p) => ({ id: p.id, from: p.courierId, to: board[p.id] ?? null, status: p.status }));
}
