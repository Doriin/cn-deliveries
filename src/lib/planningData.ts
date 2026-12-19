import { db } from "./db";
import { addDays, calendarDate, todayMD } from "./dates";
import { codDue, FINAL_STATUSES } from "./status";
import { isInVan } from "./courierDay";
import { addVisit, daysOff, isMovable, NOT_PLANNED, placeKey, planDay, planTask, proposePlan, type PlaceHistory, type PlanParcel } from "./planning";

/** How far back "where a courier usually goes" looks. */
const HISTORY_DAYS = 60;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export type PlanCourier = { id: string; name: string; active: boolean };

export type Plan = {
  today: string;
  /** The 7 days of the week shown, first one first. */
  days: string[];
  /** The day opened under the week. */
  day: string;
  couriers: PlanCourier[];
  /** Parcels per "courierId|day"; "|day" for the ones with no courier. */
  counts: Record<string, number>;
  /** "courierId|day" pairs with the courier on leave. */
  off: string[];
  /** The opened day: the parcels the board can move, with the courier they have now. */
  parcels: PlanParcel[];
  /** The opened day: parcels each courier already has and the board cannot move (in the van, already being returned). */
  busy: Record<string, number>;
  /** "Împarte automat" for the opened day: parcel id → courier id. */
  proposal: Record<string, string>;
};

export async function loadPlan(from: string, day: string): Promise<Plan> {
  const today = todayMD();
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const [couriers, rows, leaves] = await Promise.all([
    db.user.findMany({ where: { role: "COURIER" }, orderBy: { name: "asc" }, select: { id: true, name: true, active: true } }),
    db.shipment.findMany({
      where: { status: { notIn: [...FINAL_STATUSES, ...NOT_PLANNED] } },
      select: {
        id: true, trackingNo: true, status: true, courierId: true, desiredDate: true, clientId: true, weightGrams: true, codAmount: true,
        recipientName: true, recipientAddress: true, recipientLocality: true, senderName: true, senderAddress: true,
        client: { select: { name: true, address: true } },
        codPayments: { select: { amount: true } },
        events: { where: { undoneAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { fromStatus: true } },
      },
    }),
    db.leave.findMany({
      where: { employee: { userId: { not: null } }, startDate: { lte: calendarDate(days.at(-1)!) }, endDate: { gte: calendarDate(days[0]!) } },
      select: { startDate: true, endDate: true, employee: { select: { userId: true } } },
    }),
  ]);

  const counts: Record<string, number> = {};
  const busy: Record<string, number> = {};
  const parcels: PlanParcel[] = [];
  const withWork = new Set<string>();
  for (const s of rows) {
    const inVan = isInVan(s.status, s.events[0]?.fromStatus);
    const on = planDay({ status: s.status, desiredDate: s.desiredDate && iso(s.desiredDate), inVan }, today);
    if (!days.includes(on) && on !== day) continue;
    const key = `${s.courierId ?? ""}|${on}`;
    counts[key] = (counts[key] ?? 0) + 1;
    if (s.courierId) withWork.add(s.courierId);
    if (on !== day) continue;
    if (!isMovable({ status: s.status, inVan, courierId: s.courierId })) {
      if (s.courierId) busy[s.courierId] = (busy[s.courierId] ?? 0) + 1;
      continue;
    }
    const task = planTask(s.status);
    const atSender = task !== "delivery";
    parcels.push({
      id: s.id,
      trackingNo: s.trackingNo,
      status: s.status,
      courierId: s.courierId,
      task,
      place: placeKey(task, s.recipientLocality, s.clientId),
      placeLabel: atSender ? s.client.name : s.recipientLocality,
      name: atSender ? s.senderName ?? s.client.name : s.recipientName,
      address: atSender ? s.senderAddress ?? s.client.address ?? "" : s.recipientAddress,
      weightGrams: s.weightGrams,
      codLeft: task === "delivery" ? codDue(s.status, s.codAmount, s.codPayments.reduce((a, p) => a + p.amount, 0)) : 0,
    });
  }

  // A switched-off courier stays on the board while they still have parcels, so they can be moved to someone else.
  const shown = couriers.filter((c) => c.active || withWork.has(c.id));
  const off = daysOff(
    leaves.flatMap((l) => (l.employee.userId ? [{ userId: l.employee.userId, start: iso(l.startDate), end: iso(l.endDate) }] : [])),
    [...new Set([...days, day])],
  );

  const waiting = parcels.filter((p) => !p.courierId);
  const working = shown.filter((c) => c.active && !off.has(`${c.id}|${day}`)).map((c) => c.id);
  let proposal: Record<string, string> = {};
  if (waiting.length && working.length) {
    const load = new Map(working.map((id) => [id, counts[`${id}|${day}`] ?? 0]));
    proposal = Object.fromEntries(proposePlan({ parcels: waiting, couriers: working, load, history: await loadHistory(working), assigned: parcels.filter((p) => p.courierId) }));
  }

  return { today, days, day, couriers: shown, counts, off: [...off], parcels, busy, proposal };
}

/** Where each courier went lately: deliveries by locality, pickups and returns by client. Undone steps do not count. */
async function loadHistory(courierIds: string[]): Promise<PlaceHistory> {
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000);
  const events = await db.statusEvent.findMany({
    where: { createdAt: { gte: since }, undoneAt: null, toStatus: { in: ["DELIVERED", "PICKED_UP", "RETURNED"] }, userId: { in: courierIds } },
    select: { userId: true, toStatus: true, shipment: { select: { recipientLocality: true, clientId: true } } },
  });
  const history: PlaceHistory = new Map();
  for (const e of events) {
    if (!e.userId) continue;
    const task = e.toStatus === "DELIVERED" ? "delivery" : e.toStatus === "PICKED_UP" ? "pickup" : "return";
    addVisit(history, placeKey(task, e.shipment.recipientLocality, e.shipment.clientId), e.userId);
  }
  return history;
}
