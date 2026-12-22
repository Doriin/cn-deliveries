import type { Prisma, SheetIssue, ShipmentStatus } from "@prisma/client";
import { db } from "./db";
import { calendarDate, dayBounds, todayMD } from "./dates";
import { codDue, FINAL_STATUSES } from "./status";
import { dayGroup, type DayGroup } from "./dayGroups";
import { cashHeld } from "./cash";
import { BANK_METHODS } from "./accounts";
import { lateness, type Late } from "./late";
import { stuckReason } from "./stuck";
import { loadWaiting, type Waiting } from "./lateSteps";
import { arrangeStops, loadRouteOrders } from "./routeOrder";

/**
 * Everything the "Today" screen shows, loaded once and shaped the same way for every design.
 * A design only decides how to draw it.
 */

export { DAY_GROUPS, dayGroup, type DayGroup } from "./dayGroups";

/** The order a courier works through their parcels: what is done, what went wrong, what is in the van, then the rest. */
const STOP_ORDER: DayGroup[] = ["done", "bad", "road", "depot", "pickup", "back"];
/** The order the office reads the day in: what needs attention first, finished parcels last. */
const LIST_ORDER: DayGroup[] = ["bad", "road", "pickup", "depot", "back", "done"];

const TZ = "Europe/Chisinau";
const clock = new Intl.DateTimeFormat("ro-MD", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Parcels that wait for their delivery date; anything already picked up or on the road counts every day. */
const WAITS_FOR_DATE: ShipmentStatus[] = ["NEW", "CONFIRMED", "AT_WAREHOUSE", "POSTPONED"];
/** How long a delivered parcel without a zone stays on the task list: it was charged nothing. */
const NO_ZONE_DAYS = 7;

const minutesOfDay = (d: Date) => {
  const [h, m] = clock.format(d).split(":").map(Number);
  return h * 60 + m;
};
/** Position of a moment on a 09:00–18:00 line, as 0–100. */
export const DAY_START_HOUR = 9;
export const DAY_END_HOUR = 18;
const onDayLine = (d: Date) => Math.min(100, Math.max(0, ((minutesOfDay(d) - DAY_START_HOUR * 60) / ((DAY_END_HOUR - DAY_START_HOUR) * 60)) * 100));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

export type DayParcel = {
  id: string;
  trackingNo: string;
  /** Last block of the tracking number, enough to tell parcels apart on one day. */
  short: string;
  status: ShipmentStatus;
  group: DayGroup;
  reason: string | null;
  /** Failed delivery attempts so far. */
  attempts: number;
  /** Why it should probably go back to its sender (see `src/lib/stuck.ts`). */
  stuck: "attempts" | "days" | null;
  /** Behind its delivery day, or with the courier since an earlier day (see `src/lib/late.ts`). */
  late: Late | null;
  /** Whole days since it reached its current status. */
  daysWaiting: number;
  who: string;
  phone: string;
  city: string | null;
  addr: string;
  client: string;
  /** Where a parcel still to be collected is picked up from. */
  pickup: string | null;
  courierId: string | null;
  courierName: string | null;
  desiredDate: Date | null;
  /** bani */
  cod: number;
  /** bani still to collect */
  codLeft: number;
  /** When it reached its current state, "15:32". */
  time: string;
  /** Same moment as a position on the 09–18 line (0–100). */
  at: number;
  noZone: boolean;
  /** Something in the client's sheet or shop the office has to look at. */
  sheetIssue: SheetIssue | null;
  fromShop: boolean;
  notes: string | null;
  /** What the recipient wrote for the driver on the tracking page. */
  recipientNote: string | null;
  pieces: number;
  weightGrams: number;
};

export type DayCourier = {
  id: string;
  name: string;
  /** False for a courier whose account was switched off but who still has parcels or cash. */
  active: boolean;
  initials: string;
  phone: string | null;
  /** Parcels on this courier today, in working order. */
  stops: DayParcel[];
  done: number;
  total: number;
  left: number;
  /** The stop the courier is on, or the next one. */
  now: DayParcel | null;
  /** Cash collected and not yet handed to the office, bani. */
  cash: number;
  cashPayments: number;
};

export type DayTask =
  /** A driver worked without signal on a parcel that changed meanwhile. */
  | { kind: "check"; waiting: Waiting }
  | { kind: "problem"; parcel: DayParcel }
  | { kind: "stuck"; parcel: DayParcel }
  | { kind: "sheet"; parcel: DayParcel }
  | { kind: "late"; parcel: DayParcel }
  | { kind: "confirm"; parcel: DayParcel }
  | { kind: "assign"; parcel: DayParcel }
  | { kind: "zone"; parcel: DayParcel }
  | { kind: "cash"; courier: DayCourier }
  | { kind: "sync"; count: number }
  | { kind: "bank"; count: number; amount: number };

export type Day = {
  /** YYYY-MM-DD in Moldova time. */
  date: string;
  /** Position of "now" on the 09–18 line and its clock time. */
  now: { at: number; time: string };
  parcels: DayParcel[];
  counts: Record<DayGroup | "all", number>;
  couriers: DayCourier[];
  /** Active parcels with no courier. */
  unassigned: DayParcel[];
  /** bani */
  sums: { collected: number; road: number; depot: number; total: number; cashHeld: number };
  tasks: DayTask[];
  createdToday: number;
  /** For "assign to" menus. */
  courierOptions: { id: string; name: string }[];
};

export async function loadDay(): Promise<Day> {
  const nowDate = new Date();
  const date = todayMD(nowDate);
  const today = calendarDate(date);
  const { start, end } = dayBounds(date);
  const include = {
    client: { select: { name: true, address: true } },
    courier: { select: { name: true } },
    codPayments: { select: { amount: true, collectedAt: true } },
    events: { where: { toStatus: { in: ["FAILED_ATTEMPT", "AT_WAREHOUSE", "OUT_FOR_DELIVERY"] }, undoneAt: null }, select: { toStatus: true, createdAt: true }, orderBy: { createdAt: "desc" } },
  } satisfies Prisma.ShipmentInclude;
  const [rows, unpriced, allCouriers, held, syncErrors, createdToday, orders, bank, waiting] = await Promise.all([
    db.shipment.findMany({ where: { OR: [{ status: { notIn: FINAL_STATUSES } }, { deliveredAt: { gte: start, lt: end } }] }, include }),
    db.shipment.findMany({
      where: { status: "DELIVERED", deliveredAt: { gte: new Date(start.getTime() - NO_ZONE_DAYS * 86_400_000), lt: start }, zoneId: null, feeOverridden: false },
      include,
    }),
    db.user.findMany({ where: { role: "COURIER" }, orderBy: { name: "asc" }, select: { id: true, name: true, phone: true, active: true } }),
    cashHeld(),
    db.sheetSyncLog.count({ where: { startedAt: { gte: start }, errors: { gt: 0 } } }),
    db.shipment.count({ where: { createdAt: { gte: start, lt: end } } }),
    loadRouteOrders(date),
    db.codPayment.aggregate({ where: { confirmedAt: null, method: { in: BANK_METHODS } }, _count: true, _sum: { amount: true } }),
    loadWaiting(),
  ]);

  const toParcel = (s: (typeof rows)[number], group: DayGroup): DayParcel => {
    const paid = s.codPayments.reduce((a, p) => a + p.amount, 0);
    const moment = s.deliveredAt ?? s.updatedAt;
    const attempts = s.events.filter((e) => e.toStatus === "FAILED_ATTEMPT").length;
    // When it reached its current status (events come newest first).
    const since = s.events.find((e) => e.toStatus === s.status)?.createdAt ?? s.updatedAt;
    return {
      id: s.id,
      trackingNo: s.trackingNo,
      short: s.trackingNo.split("-").pop() ?? s.trackingNo,
      status: s.status,
      group,
      reason: s.statusReason,
      attempts,
      stuck: stuckReason({ status: s.status, attempts, since }, nowDate),
      late: lateness({ status: s.status, desiredDate: s.desiredDate, since }, date),
      daysWaiting: Math.floor((nowDate.getTime() - since.getTime()) / 86_400_000),
      who: s.recipientName,
      phone: s.recipientPhone,
      city: s.recipientLocality,
      addr: s.recipientAddress,
      client: s.client.name,
      pickup: s.senderAddress ?? s.client.address ?? null,
      courierId: s.courierId,
      courierName: s.courier?.name ?? null,
      desiredDate: s.desiredDate,
      cod: s.codAmount,
      codLeft: codDue(s.status, s.codAmount, paid),
      time: clock.format(moment),
      at: onDayLine(moment),
      // Without a zone and without a fee typed by hand, the order is charged nothing.
      noZone: !s.zoneId && !s.feeOverridden,
      sheetIssue: s.sheetIssue,
      fromShop: s.source === "SHOP",
      notes: s.notes,
      recipientNote: s.recipientNote,
      pieces: s.pieces,
      weightGrams: s.weightGrams,
    };
  };
  const parcels: DayParcel[] = [];
  let collected = 0;
  for (const s of rows) {
    const group = dayGroup(s.status);
    if (!group) continue;
    collected += s.codPayments.filter((p) => p.collectedAt >= start && p.collectedAt < end).reduce((a, p) => a + p.amount, 0);
    parcels.push(toParcel(s, group));
  }
  parcels.sort((a, b) => LIST_ORDER.indexOf(a.group) - LIST_ORDER.indexOf(b.group) || (a.group === "done" ? b.at - a.at : 0) || b.trackingNo.localeCompare(a.trackingNo));

  const todayParcels = parcels.filter((p) => !WAITS_FOR_DATE.includes(p.status) || !p.desiredDate || p.desiredDate <= today);
  const counts = { all: todayParcels.length, bad: 0, pickup: 0, depot: 0, road: 0, back: 0, done: 0 } as Day["counts"];
  for (const p of todayParcels) counts[p.group] += 1;

  // A switched-off courier stays in view while they still have parcels or cash, so the office can move them.
  const open = new Set(parcels.filter((p) => p.group !== "done").map((p) => p.courierId));
  const couriers = allCouriers.filter((c) => c.active || open.has(c.id) || held.has(c.id));
  const inactive = new Set(couriers.filter((c) => !c.active).map((c) => c.id));
  const dayCouriers: DayCourier[] = couriers.map((c) => {
    const mine = todayParcels.filter((p) => p.courierId === c.id).map((p) => ({ ...p, address: p.addr, locality: p.city }));
    const stops: DayParcel[] = arrangeStops(mine, orders.get(c.id)).sort((a, b) => STOP_ORDER.indexOf(a.group) - STOP_ORDER.indexOf(b.group) || (a.group === "done" ? a.at - b.at : 0));
    const done = stops.filter((p) => p.group === "done").length;
    const h = held.get(c.id);
    return {
      id: c.id,
      name: c.name,
      active: c.active,
      initials: initials(c.name),
      phone: c.phone,
      stops,
      done,
      total: stops.length,
      left: stops.length - done,
      now: stops.find((p) => p.status === "OUT_FOR_DELIVERY") ?? stops.find((p) => p.group !== "done" && p.group !== "bad") ?? stops.find((p) => p.group === "bad") ?? null,
      cash: h?.amount ?? 0,
      cashPayments: h?.payments ?? 0,
    };
  });

  const active = parcels.filter((p) => p.group !== "done");
  const unassigned = active.filter((p) => !p.courierId || inactive.has(p.courierId));
  // Parcels still at the client are collected on a later trip, so they are not money on the road today.
  const road = todayParcels.filter((p) => p.group !== "done" && p.group !== "depot" && p.group !== "pickup").reduce((a, p) => a + p.codLeft, 0);
  const depot = todayParcels.filter((p) => p.group === "depot").reduce((a, p) => a + p.codLeft, 0);

  // One row per parcel: a late one that also waits for a confirmation or a courier is listed as late, with that button.
  const late = active.filter((p) => p.late && !p.stuck).sort((a, b) => b.late!.days - a.late!.days);
  const tasks: DayTask[] = [
    ...waiting.map((w) => ({ kind: "check" as const, waiting: w })),
    ...active.filter((p) => p.group === "bad" && !p.stuck).map((parcel) => ({ kind: "problem" as const, parcel })),
    ...active.filter((p) => p.stuck).map((parcel) => ({ kind: "stuck" as const, parcel })),
    ...active.filter((p) => p.sheetIssue === "CHANGED" || p.sheetIssue === "REMOVED").map((parcel) => ({ kind: "sheet" as const, parcel })),
    ...late.map((parcel) => ({ kind: "late" as const, parcel })),
    ...active.filter((p) => p.status === "NEW" && !late.includes(p)).map((parcel) => ({ kind: "confirm" as const, parcel })),
    ...unassigned.filter((p) => p.status !== "NEW" && p.group !== "bad" && !late.includes(p)).map((parcel) => ({ kind: "assign" as const, parcel })),
    ...[...parcels, ...unpriced.map((s) => toParcel(s, "done"))].filter((p) => p.noZone).map((parcel) => ({ kind: "zone" as const, parcel })),
    ...dayCouriers.filter((c) => c.cash > 0).map((courier) => ({ kind: "cash" as const, courier })),
    ...(syncErrors > 0 ? [{ kind: "sync" as const, count: syncErrors }] : []),
    ...(bank._count > 0 ? [{ kind: "bank" as const, count: bank._count, amount: bank._sum.amount ?? 0 }] : []),
  ];

  return {
    date,
    now: { at: onDayLine(nowDate), time: clock.format(nowDate) },
    parcels,
    counts,
    couriers: dayCouriers,
    unassigned,
    sums: { collected, road, depot, total: collected + road + depot, cashHeld: dayCouriers.reduce((a, c) => a + c.cash, 0) },
    tasks,
    createdToday,
    courierOptions: couriers.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name })),
  };
}
