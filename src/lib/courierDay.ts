import type { ShipmentStatus } from "@prisma/client";
import { calendarDate, dayBounds, todayMD } from "./dates";
import { codDue, FINAL_STATUSES } from "./status";
import { batchTarget, codAtDoor, COURIER_ORDER, COURIER_SECTIONS, courierSection, matchesParcel, type CourierSection } from "./courier";
import { arrangeStops, groupByPlace, loadRouteOrders, type RouteStop } from "./routeOrder";
import { normalizeLocality } from "./text";

/**
 * The courier's day: the parcels still open, in working order. The courier app splits them over its tabs (`courierTabs`),
 * the office sees them as one list (courierRoute.ts).
 */

export type CourierStop = {
  id: string;
  trackingNo: string;
  status: ShipmentStatus;
  section: CourierSection;
  reason: string | null;
  /** What was written with the last step, e.g. the courier's own reason. */
  note: string | null;
  /** The parcel is still at the sender: the stop is where it gets collected. */
  atPickup: boolean;
  /** In the van: picked up, out for delivery, or failed, refused or postponed at the door and not yet left at the warehouse. */
  inVan: boolean;
  /** Its delivery day is still to come: listed only because it is in the van. */
  later: boolean;
  /** At the warehouse (or, for a return, waiting there) because this courier left it there today. */
  leftToday: boolean;
  /** Where to go: the sender for a pickup or a return. Null when the sender has no address on file. */
  address: string | null;
  locality: string | null;
  /** Who is met there. */
  name: string;
  phone: string | null;
  /** The recipient's other number, for when they do not answer. */
  backupPhone: string | null;
  recipientName: string;
  recipientAddress: string;
  recipientLocality: string | null;
  clientId: string;
  client: string;
  /** Where the parcel is collected, and where it goes back if it is not delivered. */
  sender: { address: string | null; phone: string | null };
  /** Cash owed to the client, to leave with them when their parcel is picked up, bani. */
  toLeave: number;
  /** bani still to collect at delivery */
  codLeft: number;
  /** bani the courier takes if it is delivered now, also on a second try */
  codAtDoor: number;
  notes: string | null;
  /** What the recipient wrote for the driver on the tracking page. */
  recipientNote: string | null;
  pieces: number;
  weightGrams: number;
};

export type CourierDelivered = { id: string; trackingNo: string; address: string; locality: string | null; name: string };

export type CourierDay = {
  /** Open parcels due today or earlier, in working order. */
  stops: CourierStop[];
  delivered: CourierDelivered[];
  /** Cash collected, minus what was given to clients, not yet handed to the office, bani. */
  cashHeld: number;
  /** COD still to collect on the open deliveries, bani. */
  codToCollect: number;
  /** The office's order of the stops for today (shipment ids), empty when it kept the address order. */
  routeOrder: string[];
};

/** One visit to a client: what to pick up there and what to give back. */
export type ClientStop = {
  key: string;
  clientId: string;
  client: string;
  address: string | null;
  phone: string | null;
  toLeave: number;
  pickUp: CourierStop[];
  giveBack: CourierStop[];
};

export type CourierTabs = {
  /** Out for delivery, by locality. */
  deliver: { locality: string | null; stops: CourierStop[] }[];
  retry: CourierStop[];
  pickups: ClientStop[];
  /** At the warehouse, to load. */
  load: CourierStop[];
  /** Returns waiting at the warehouse, to take along to their client. */
  returns: CourierStop[];
  /** In the van, to leave at the warehouse. */
  unload: CourierStop[];
  /** Left at the warehouse today. */
  left: CourierStop[];
  /** Blocked until the office decides. */
  held: CourierStop[];
};

/** Working order: out for delivery, failed attempts to retry, pickups, then whatever else is on the courier. */
export function stopRank(status: ShipmentStatus): number {
  return COURIER_SECTIONS.indexOf(courierSection(status)) * 100 + COURIER_ORDER.indexOf(status);
}

export function orderStops<T extends RouteStop & { status: ShipmentStatus }>(stops: T[], saved: readonly string[] = []): T[] {
  return arrangeStops(stops, saved).sort((a, b) => stopRank(a.status) - stopRank(b.status));
}

/** A client with several pickup addresses is several stops. */
export function stopKey(clientId: string, address: string | null): string {
  let h = 5381;
  for (const c of normalizeLocality(address ?? "")) h = (h * 33 + c.codePointAt(0)!) >>> 0;
  return `${clientId}-${h.toString(36)}`;
}

/** The client stops in route order: by address, or where the office put their first parcel (`saved`). */
function routeOfClients(clients: ClientStop[], saved: readonly string[]): ClientStop[] {
  const at = new Map(saved.map((id, i) => [id, i]));
  const first = (c: ClientStop) => Math.min(...[...c.pickUp, ...c.giveBack].map((s) => at.get(s.id) ?? Infinity));
  const placed = clients.filter((c) => first(c) < Infinity).sort((a, b) => first(a) - first(b)).map((c) => c.key);
  return arrangeStops(clients.map((c) => ({ id: c.key, address: c.address, locality: null, c })), placed).map((x) => x.c);
}

/** `stops` in working order; `saved` is the office's order of the day. */
export function courierTabs(stops: CourierStop[], saved: readonly string[] = []): CourierTabs {
  const clients = new Map<string, ClientStop>();
  for (const s of stops) {
    // A return left at the warehouse today is not with the courier: it goes to its client from tomorrow.
    if (!batchTarget("visit", s.status) || s.leftToday) continue;
    const key = stopKey(s.clientId, s.sender.address);
    const at = clients.get(key) ?? { key, clientId: s.clientId, client: s.client, address: s.sender.address, phone: s.sender.phone, toLeave: 0, pickUp: [], giveBack: [] };
    at.toLeave = Math.max(at.toLeave, s.toLeave);
    (s.atPickup ? at.pickUp : at.giveBack).push(s);
    clients.set(key, at);
  }
  return {
    deliver: groupByPlace(stops.filter((s) => s.status === "OUT_FOR_DELIVERY")),
    retry: stops.filter((s) => s.status === "FAILED_ATTEMPT"),
    pickups: routeOfClients([...clients.values()], saved),
    // A parcel postponed at the door goes out again on its day; until then it is left at the warehouse.
    load: stops.filter((s) => batchTarget("load", s.status) && s.status !== "RETURNING" && !s.leftToday && !(s.inVan && s.later)),
    returns: stops.filter((s) => s.status === "RETURNING" && !s.leftToday),
    unload: stops.filter((s) => s.inVan && batchTarget("unload", s.status) && (s.status !== "POSTPONED" || s.later)),
    left: stops.filter((s) => s.leftToday),
    held: stops.filter((s) => s.status === "ON_HOLD"),
  };
}

const ALWAYS_IN_VAN: ShipmentStatus[] = ["PICKED_UP", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT", "REFUSED"];

/** `lastFrom`: the status the parcel came from with its last step. A postponed parcel is in the van if it was postponed at the door. */
export function isInVan(status: ShipmentStatus, lastFrom: ShipmentStatus | null | undefined): boolean {
  if (status === "POSTPONED") return lastFrom === "OUT_FOR_DELIVERY" || lastFrom === "FAILED_ATTEMPT";
  return ALWAYS_IN_VAN.includes(status);
}

/** A parcel waiting for its delivery day enters the list on that day; one in the van, or a return, is listed whatever its date. */
export function onTheList(p: { status: ShipmentStatus; inVan: boolean; later: boolean }): boolean {
  return p.inVan || p.status === "RETURNING" || !p.later;
}

/** What to leave with the client at this stop, bani: what may be paid to them now, where a parcel is picked up from them. */
export function cashToLeave(status: ShipmentStatus, balance: number | undefined): number {
  return courierSection(status) === "pickup" ? Math.max(0, balance ?? 0) : 0;
}

export async function loadCourierDay(courierId: string): Promise<CourierDay> {
  const { db } = await import("./db");
  const { cashHeld } = await import("./cash");
  const { loadAccounts } = await import("./clientAccounts");
  const today = todayMD();
  const { start, end } = dayBounds(today);
  const [found, done, cash, orders] = await Promise.all([
    db.shipment.findMany({
      where: {
        courierId,
        status: { notIn: FINAL_STATUSES },
        OR: [{ desiredDate: null }, { desiredDate: { lte: calendarDate(today) } }, { status: { in: [...ALWAYS_IN_VAN, "POSTPONED", "RETURNING"] } }],
      },
      include: { client: { select: { name: true, address: true, phone: true } }, codPayments: { select: { amount: true } }, events: { where: { undoneAt: null }, orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    db.shipment.findMany({
      where: { courierId, deliveredAt: { gte: start, lt: end } },
      orderBy: { deliveredAt: "desc" },
      select: { id: true, trackingNo: true, recipientAddress: true, recipientLocality: true, recipientName: true },
    }),
    cashHeld(courierId),
    loadRouteOrders(today, courierId),
  ]);
  const rows = found
    .map((s) => ({ ...s, inVan: isInVan(s.status, s.events[0]?.fromStatus), later: !!s.desiredDate && s.desiredDate > calendarDate(today) }))
    .filter(onTheList);

  const pickups = [...new Set(rows.filter((s) => courierSection(s.status) === "pickup").map((s) => s.clientId))];
  const balances = new Map(pickups.length ? (await loadAccounts({ id: { in: pickups } })).map((a) => [a.client.id, a.payable]) : []);

  const stops = orderStops(
    rows.map((s): CourierStop => {
      const section = courierSection(s.status);
      const atPickup = section === "pickup";
      // A pickup and a return are both met at the sender.
      const atSender = !!batchTarget("visit", s.status);
      const sender = { address: s.senderAddress ?? s.client.address, phone: s.senderPhone ?? s.client.phone };
      const paid = s.codPayments.reduce((a, p) => a + p.amount, 0);
      const last = s.events[0];
      return {
        id: s.id,
        trackingNo: s.trackingNo,
        status: s.status,
        section,
        reason: s.statusReason,
        note: last?.note ?? null,
        atPickup,
        inVan: s.inVan,
        later: s.later,
        leftToday: (s.status === "AT_WAREHOUSE" || s.status === "RETURNING") && !!last && last.toStatus === s.status && last.userId === courierId && last.createdAt >= start,
        address: atSender ? sender.address : s.recipientAddress,
        locality: atSender ? null : s.recipientLocality,
        name: atSender ? s.senderName ?? s.client.name : s.recipientName,
        phone: atSender ? sender.phone : s.recipientPhone,
        backupPhone: atSender ? null : s.backupPhone,
        recipientName: s.recipientName,
        recipientAddress: s.recipientAddress,
        recipientLocality: s.recipientLocality,
        clientId: s.clientId,
        client: s.client.name,
        sender,
        toLeave: cashToLeave(s.status, balances.get(s.clientId)),
        codLeft: codDue(s.status, s.codAmount, paid),
        codAtDoor: codAtDoor(s.status, s.codAmount, paid),
        notes: s.notes,
        recipientNote: s.recipientNote,
        pieces: s.pieces,
        weightGrams: s.weightGrams,
      };
    }),
    orders.get(courierId),
  );

  return {
    stops,
    delivered: done.map((s) => ({ id: s.id, trackingNo: s.trackingNo, address: s.recipientAddress, locality: s.recipientLocality, name: s.recipientName })),
    cashHeld: cash.get(courierId)?.amount ?? 0,
    codToCollect: stops.reduce((a, s) => a + s.codLeft, 0),
    routeOrder: orders.get(courierId) ?? [],
  };
}

/**
 * What a courier finds by typing: the label's last digits among their open parcels, or a name, phone or street among
 * their parcels of the day (also the ones delivered today).
 */
export async function findOwnParcels(courierId: string, q: { tail: string } | { text: string }): Promise<{ id: string; trackingNo: string; name: string; address: string; locality: string | null }[]> {
  const { db } = await import("./db");
  if ("tail" in q) {
    const rows = await db.shipment.findMany({
      where: { courierId, status: { notIn: FINAL_STATUSES }, trackingNo: { endsWith: q.tail } },
      select: { id: true, trackingNo: true, recipientName: true, recipientAddress: true, recipientLocality: true },
      orderBy: { trackingNo: "asc" },
      take: 20,
    });
    return rows.map((s) => ({ id: s.id, trackingNo: s.trackingNo, name: s.recipientName, address: s.recipientAddress, locality: s.recipientLocality }));
  }
  const today = todayMD();
  const { start, end } = dayBounds(today);
  const ids = (await loadCourierDay(courierId)).stops.map((s) => s.id);
  const rows = await db.shipment.findMany({
    where: { courierId, OR: [{ id: { in: ids } }, { deliveredAt: { gte: start, lt: end } }] },
    select: { id: true, trackingNo: true, recipientName: true, recipientAddress: true, recipientLocality: true, recipientPhone: true, backupPhone: true },
  });
  const order = new Map(ids.map((id, i) => [id, i]));
  return rows
    .filter((s) => matchesParcel([s.recipientName, s.recipientAddress, s.recipientLocality, s.recipientPhone, s.backupPhone], q.text))
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
    .slice(0, 20)
    .map((s) => ({ id: s.id, trackingNo: s.trackingNo, name: s.recipientName, address: s.recipientAddress, locality: s.recipientLocality }));
}
