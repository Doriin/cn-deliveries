import type { ShipmentStatus } from "@prisma/client";
import { addDays, calendarDate, isDay } from "./dates";
import { MAX } from "./portal";
import { FINAL_STATUSES } from "./status";

/**
 * What a recipient changes by themself on the tracking page (`src/app/track`): the day, the address and a message for the
 * driver. Pure rules; saved by `changeByRecipient()` in `src/lib/shipments.ts`.
 */

/** Then it takes a call: a parcel cannot be put off again and again. */
export const MAX_RECIPIENT_CHANGES = 5;
export const RECIPIENT_NOTE_MAX = 200;
/** How many working days ahead are offered. */
const DAYS_OFFERED = 10;
const MIN_ADDRESS = 3;

/** The order fields a recipient can change, in the order they are shown. */
export const RECIPIENT_FIELDS = ["desiredDate", "recipientAddress", "recipientNote"] as const;
export type RecipientField = (typeof RECIPIENT_FIELDS)[number];

export type RecipientOrder = {
  status: ShipmentStatus;
  pickedUp: boolean;
  desiredDate: Date | null;
  recipientAddress: string;
  recipientLocality: string | null;
  recipientNote: string | null;
  /** How many times the recipient changed it before. */
  changes: number;
};

/** Everything until the driver sets out with it; on the way, only a message. A blocked parcel or one going back is the office's to decide. */
export function recipientMay(status: ShipmentStatus): "all" | "note" | null {
  if (status === "OUT_FOR_DELIVERY") return "note";
  if (FINAL_STATUSES.includes(status) || status === "ON_HOLD" || status === "REFUSED" || status === "RETURNING") return null;
  return "all";
}

const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const working = (day: string) => ![0, 6].includes(calendarDate(day).getUTCDay());

/** The days offered, YYYY-MM-DD: working days from tomorrow, and not before the sender's own day while they still have the parcel. */
export function recipientDays(o: Pick<RecipientOrder, "status" | "pickedUp" | "desiredDate">, today: string): string[] {
  if (recipientMay(o.status) !== "all") return [];
  const planned = iso(o.desiredDate);
  let day = addDays(today, 1);
  if (!o.pickedUp && planned && planned > day) day = planned;
  const days: string[] = [];
  for (; days.length < DAYS_OFFERED; day = addDays(day, 1)) {
    if (working(day) && (day !== planned || o.status === "FAILED_ATTEMPT")) days.push(day);
  }
  return days;
}

export type RecipientInput = { day: string | null; address: string | null; note: string | null };
export type RecipientPlan =
  | { error: string }
  /** `postpone`: a failed delivery goes to the chosen day. Nothing in `changed`: the same form came twice. */
  | { error?: undefined; changed: { desiredDate?: Date; recipientAddress?: string; recipientNote?: string }; postpone: boolean };

const oneLine = (s: string | null) => s?.replace(/\s+/g, " ").trim() || null;

export function planRecipientChange(o: RecipientOrder, input: RecipientInput, today: string): RecipientPlan {
  const [address, note] = [oneLine(input.address), oneLine(input.note)];
  const may = recipientMay(o.status);
  if (!may) return { error: "recipientTooLate" };
  if (may === "note" && (input.day || address)) return { error: "recipientOnTheWay" };
  if (!input.day && !address && !note) return { error: "recipientNothing" };
  // Another locality can mean another price, which the sender pays: that goes through the office.
  if (address && !o.recipientLocality) return { error: "recipientTooLate" };
  if (address && address.length < MIN_ADDRESS) return { error: "addressTooShort" };
  if ((address?.length ?? 0) > MAX.text || (note?.length ?? 0) > RECIPIENT_NOTE_MAX) return { error: "textTooLong" };
  const failed = o.status === "FAILED_ATTEMPT";
  const newDay = input.day && (failed || input.day !== iso(o.desiredDate)) ? input.day : null;
  if (newDay && (!isDay(newDay) || !recipientDays(o, today).includes(newDay))) return { error: "invalidDate" };

  const changed = {
    ...(newDay && { desiredDate: calendarDate(newDay) }),
    ...(address && address !== o.recipientAddress && { recipientAddress: address }),
    ...(note && note !== o.recipientNote && { recipientNote: note }),
  };
  if (Object.keys(changed).length && o.changes >= MAX_RECIPIENT_CHANGES) return { error: "recipientTooMany" };
  return { changed, postpone: failed && !!newDay };
}

/** What recipients changed, from the history records of an order (`{ field: [before, after] }`). */
export function recipientFields(changes: { data: unknown }[]): RecipientField[] {
  const seen = new Set(changes.flatMap((c) => Object.keys((c.data as object | null) ?? {})));
  return RECIPIENT_FIELDS.filter((f) => seen.has(f));
}
