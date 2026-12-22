import type { ShipmentStatus } from "@prisma/client";
import { dayPassed } from "./dates";

export const STATUSES: ShipmentStatus[] = [
  "NEW",
  "CONFIRMED",
  "PICKED_UP",
  "AT_WAREHOUSE",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "FAILED_ATTEMPT",
  "POSTPONED",
  "ON_HOLD",
  "REFUSED",
  "RETURNING",
  "RETURNED",
  "CANCELLED",
  "LOST",
];

/**
 * RETURNED can follow any undeliverable state directly when the parcel goes straight back to the sender; RETURNING is for a return that takes time.
 * LOST (office only) is possible whenever CN Deliveries has the parcel.
 */
export const TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  NEW: ["CONFIRMED", "PICKED_UP", "ON_HOLD", "CANCELLED"],
  CONFIRMED: ["PICKED_UP", "ON_HOLD", "CANCELLED"],
  PICKED_UP: ["AT_WAREHOUSE", "OUT_FOR_DELIVERY", "ON_HOLD", "LOST"],
  AT_WAREHOUSE: ["OUT_FOR_DELIVERY", "POSTPONED", "ON_HOLD", "RETURNING", "RETURNED", "LOST"],
  OUT_FOR_DELIVERY: ["DELIVERED", "FAILED_ATTEMPT", "POSTPONED", "REFUSED", "AT_WAREHOUSE", "ON_HOLD", "LOST"],
  FAILED_ATTEMPT: ["OUT_FOR_DELIVERY", "AT_WAREHOUSE", "POSTPONED", "ON_HOLD", "RETURNING", "RETURNED", "LOST"],
  POSTPONED: ["OUT_FOR_DELIVERY", "AT_WAREHOUSE", "ON_HOLD", "RETURNING", "RETURNED", "LOST"],
  ON_HOLD: ["CONFIRMED", "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "RETURNING", "RETURNED", "CANCELLED", "LOST"],
  REFUSED: ["RETURNING", "RETURNED", "AT_WAREHOUSE", "LOST"],
  RETURNING: ["RETURNED", "AT_WAREHOUSE", "LOST"],
  RETURNED: [],
  DELIVERED: [],
  CANCELLED: [],
  LOST: [],
};

export const FINAL_STATUSES: ShipmentStatus[] = ["DELIVERED", "RETURNED", "CANCELLED", "LOST"];

/** Steps that mean the courier has the parcel: once one of them happened, the order can no longer be cancelled or confirmed again. */
export const PICKED_UP_STATUSES: ShipmentStatus[] = ["PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "DELIVERED", "FAILED_ATTEMPT", "POSTPONED", "REFUSED", "RETURNING", "RETURNED", "LOST"];

/** Whether the parcel was ever picked up, from its history (steps undone by the office do not count). */
export const wasPickedUp = (events: { toStatus: ShipmentStatus; undoneAt: Date | null }[]): boolean =>
  events.some((e) => !e.undoneAt && PICKED_UP_STATUSES.includes(e.toStatus));

/** Where a blocked parcel can go while it is still at its sender. */
const HELD_AT_SENDER: ShipmentStatus[] = ["CONFIRMED", "PICKED_UP", "CANCELLED"];

/**
 * The statuses an order can move to. A blocked parcel that was already picked up can no longer be cancelled or confirmed; one
 * that never was can only be confirmed, picked up or cancelled: it cannot come back, and no return is charged for it.
 */
export function allowedNext(from: ShipmentStatus, pickedUp: boolean): ShipmentStatus[] {
  const next = TRANSITIONS[from];
  if (from !== "ON_HOLD") return next;
  return next.filter((s) => (pickedUp ? s !== "CANCELLED" && s !== "CONFIRMED" : HELD_AT_SENDER.includes(s)));
}

/**
 * No COD is expected while a delivery failed or is blocked, nor once the parcel goes back or the order is cancelled.
 * Nothing is collected, so nothing is owed to the client; the COD counts again only when the parcel is sent out again.
 */
export const COD_NOT_DUE: ShipmentStatus[] = ["FAILED_ATTEMPT", "ON_HOLD", "REFUSED", "RETURNING", "RETURNED", "CANCELLED", "LOST"];

/** COD still to collect on a parcel, bani. */
export function codDue(status: ShipmentStatus, codAmount: number, paid: number): number {
  return COD_NOT_DUE.includes(status) ? 0 : Math.max(0, codAmount - paid);
}

/**
 * Whether a new COD payment of `amount` bani can be recorded. Returns an error key (under `errors.`) or null.
 * Nothing is taken on a closed parcel or one whose COD is not due, and never more than is left to collect.
 */
export function checkCodPayment(i: { status: ShipmentStatus; codAmount: number; paid: number; amount: number }): string | null {
  if (i.amount <= 0) return "invalidAmount";
  if (FINAL_STATUSES.includes(i.status) || COD_NOT_DUE.includes(i.status) || i.codAmount - i.paid <= 0) return "codNotDue";
  if (i.amount > i.codAmount - i.paid) return "amountTooHigh";
  return null;
}

/** Shipments that need an office decision (call the recipient, fix the address, arrange a return...). */
export const PROBLEM_STATUSES: ShipmentStatus[] = ["FAILED_ATTEMPT", "ON_HOLD", "REFUSED"];

export const FAILURE_REASONS = ["NO_ANSWER", "ABSENT", "WRONG_ADDRESS", "NO_MONEY", "OTHER"] as const;
export const HOLD_REASONS = ["DAMAGED", "ADDRESS_UNCLEAR", "UNPAID", "CLIENT_REQUEST", "OTHER"] as const;
export const REFUSAL_REASONS = ["CHANGED_MIND", "DAMAGED", "WRONG_ITEM", "OTHER"] as const;

export function reasonsFor(status: ShipmentStatus): readonly string[] {
  if (status === "FAILED_ATTEMPT") return FAILURE_REASONS;
  if (status === "ON_HOLD") return HOLD_REASONS;
  if (status === "REFUSED") return REFUSAL_REASONS;
  return [];
}

/** Tailwind classes for status badges: a soft tint, with the solid colour kept for the dot. */
export const STATUS_COLORS: Record<ShipmentStatus, string> = {
  NEW: "bg-slate-100 text-slate-700",
  CONFIRMED: "bg-sky-50 text-sky-800",
  PICKED_UP: "bg-brand-50 text-brand-800",
  AT_WAREHOUSE: "bg-indigo-50 text-indigo-800",
  OUT_FOR_DELIVERY: "bg-accent-100 text-amber-900",
  DELIVERED: "bg-emerald-50 text-emerald-800",
  FAILED_ATTEMPT: "bg-orange-50 text-orange-800",
  POSTPONED: "bg-yellow-50 text-yellow-800",
  ON_HOLD: "bg-red-50 text-red-800",
  REFUSED: "bg-rose-50 text-rose-800",
  RETURNING: "bg-purple-50 text-purple-800",
  RETURNED: "bg-stone-100 text-stone-700",
  CANCELLED: "bg-slate-100 text-slate-500 line-through",
  LOST: "bg-red-100 text-red-900",
};

/** Solid colours: badge dots, the dashboard flow, timelines. */
export const STATUS_DOT: Record<ShipmentStatus, string> = {
  NEW: "bg-slate-400",
  CONFIRMED: "bg-sky-500",
  PICKED_UP: "bg-brand-500",
  AT_WAREHOUSE: "bg-indigo-500",
  OUT_FOR_DELIVERY: "bg-accent-500",
  DELIVERED: "bg-emerald-500",
  FAILED_ATTEMPT: "bg-orange-500",
  POSTPONED: "bg-yellow-500",
  ON_HOLD: "bg-red-500",
  REFUSED: "bg-rose-500",
  RETURNING: "bg-purple-500",
  RETURNED: "bg-stone-400",
  CANCELLED: "bg-slate-300",
  LOST: "bg-red-700",
};

/** What a status means at a glance; the chosen design decides how each tone is drawn. */
export type StatusTone = "wait" | "hold" | "road" | "bad" | "back" | "done" | "off";
export const STATUS_TONE: Record<ShipmentStatus, StatusTone> = {
  NEW: "wait", CONFIRMED: "wait", PICKED_UP: "road", AT_WAREHOUSE: "hold", OUT_FOR_DELIVERY: "road", DELIVERED: "done",
  FAILED_ATTEMPT: "bad", POSTPONED: "hold", ON_HOLD: "bad", REFUSED: "bad", RETURNING: "back", RETURNED: "back", CANCELLED: "off", LOST: "bad",
};

/** The normal journey of a parcel, used wherever progress is drawn as a route. */
export const MAIN_FLOW: ShipmentStatus[] = ["NEW", "CONFIRMED", "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "DELIVERED"];

export type TransitionInput = {
  from: ShipmentStatus;
  to: ShipmentStatus;
  reason?: string | null;
  codAmount: number;
  codPaid: number;
  newDate?: Date | null;
  /** The day of the step (YYYY-MM-DD): a parcel is not postponed to a day before it. */
  today?: string;
  /** The parcel was picked up at some point (see wasPickedUp). */
  pickedUp?: boolean;
};

/** Returns an i18n error key (under `errors.`) or null when the transition is allowed. */
export function validateTransition(i: TransitionInput): string | null {
  if (i.from === i.to) return "sameStatus";
  if (!allowedNext(i.from, !!i.pickedUp).includes(i.to)) {
    if (i.to === "CANCELLED" && i.pickedUp) return "cancelAfterPickup";
    return TRANSITIONS[i.from].includes(i.to) && !i.pickedUp ? "notPickedUp" : "invalidTransition";
  }
  const reasons = reasonsFor(i.to);
  if (reasons.length > 0 && (!i.reason || !reasons.includes(i.reason))) return "reasonRequired";
  if (i.to === "POSTPONED" && !i.newDate) return "dateRequired";
  if (i.to === "POSTPONED" && i.today && dayPassed(i.newDate, i.today)) return "invalidDate";
  if (i.to === "DELIVERED" && i.codAmount > 0 && i.codPaid < i.codAmount) return "codNotCollected";
  return null;
}
