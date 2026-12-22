import type { ShipmentStatus } from "@prisma/client";
import { addDays, calendarDate } from "./dates";
import { allowedNext } from "./status";

/** Statuses a courier may set from the app (office-only: CONFIRMED, CANCELLED). */
const COURIER_ALLOWED: ShipmentStatus[] = [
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
];

/** `pickedUp` matters for a blocked parcel only: whether it ever left its sender (see wasPickedUp). */
export function courierNextStatuses(from: ShipmentStatus, pickedUp = true): ShipmentStatus[] {
  return allowedNext(from, pickedUp).filter((s) => COURIER_ALLOWED.includes(s));
}

/** Order of the courier's daily list: what to deliver now first. */
export const COURIER_ORDER: ShipmentStatus[] = [
  "OUT_FOR_DELIVERY",
  "FAILED_ATTEMPT",
  "PICKED_UP",
  "AT_WAREHOUSE",
  "CONFIRMED",
  "NEW",
  "POSTPONED",
  "REFUSED",
  "RETURNING",
  "ON_HOLD",
];

export type ProofInput = { to: ShipmentStatus; receivedBy?: string | null; hasPhoto: boolean; hasSignature: boolean };

/** Cash left with a client and a parcel given back need the name and the signature of who took them. Returns an error key or null. */
export function checkSigned(p: { receivedBy?: string | null; hasSignature: boolean }): string | null {
  if (!p.receivedBy?.trim()) return "receivedByRequired";
  return p.hasSignature ? null : "signatureRequired";
}

/** Delivery needs the receiver's name plus a photo or a signature, a return the name and the signature. Returns an error key or null. */
export function validateProof(p: ProofInput): string | null {
  if (p.to === "RETURNED") return checkSigned(p);
  if (p.to !== "DELIVERED") return null;
  if (!p.receivedBy?.trim()) return "receivedByRequired";
  if (!p.hasPhoto && !p.hasSignature) return "proofRequired";
  return null;
}

export const CASH_METHODS = ["CASH_RECEIPT", "CASH_NO_RECEIPT"] as const;

/**
 * The COD typed at a delivery, against what is still due (bani) and what the courier saw on the screen (`seen`, bani):
 * if the office changed it meanwhile the courier must look again. Returns an error key or null.
 */
export function checkCod(c: { due: number; seen: number; amount: number | null }): string | null {
  if (c.seen !== c.due) return "codChanged";
  if (c.due <= 0) return null;
  if (c.amount === null || c.amount <= 0) return "invalidAmount";
  if (c.amount > c.due) return "amountTooHigh";
  if (c.amount < c.due) return "codNotCollected";
  return null;
}

/** The two quick days of a postponed delivery: tomorrow and the first working day after it. */
export function laterDays(today: string): [string, string] {
  const tomorrow = addDays(today, 1);
  let next = addDays(tomorrow, 1);
  while ([0, 6].includes(calendarDate(next).getUTCDay())) next = addDays(next, 1);
  return [tomorrow, next];
}

/** Pulls a CN tracking number out of a scanned barcode/QR text (QR holds the tracking URL). */
export function extractTracking(text: string): string | null {
  const m = text.toUpperCase().match(/CN-\d{6}-\d{4,}/);
  return m ? m[0] : null;
}

/** What a courier types to find a parcel: the label's number (with or without "CN", dashes or spaces), its last digits, or a name, phone or street. */
export type ParcelQuery = { tracking: string } | { tail: string } | { text: string };

export function parseQuery(input: string): ParcelQuery | null {
  const q = input.trim();
  if (!q) return null;
  const full = extractTracking(q);
  if (full) return { tracking: full };
  const digits = q.replace(/^cn/i, "").replace(/[\s-]/g, "");
  if (/^\d+$/.test(digits)) {
    if (digits.length >= 10) return { tracking: `CN-${digits.slice(0, 6)}-${digits.slice(6)}` };
    if (digits.length <= 6) return { tail: digits };
  }
  return { text: q };
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A courier's search against a parcel's name, address, phones and number: every word must appear; a phone may be typed with its leading 0. */
export function matchesParcel(fields: (string | null | undefined)[], query: string): boolean {
  const text = fold(fields.filter(Boolean).join(" "));
  const digits = fields.map((f) => (f ?? "").replace(/\D/g, "")).filter(Boolean).join(" ");
  const number = query.replace(/\D/g, "");
  if (/^[\d\s+()-]+$/.test(query.trim()) && number.length >= 4) return digits.includes(number) || (number.startsWith("0") && digits.includes(number.slice(1)));
  const words = fold(query).split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => text.includes(w));
}

export function mapsUrl(parts: (string | null | undefined)[]): string {
  const q = [...parts.filter(Boolean), "Moldova"].join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** The step a courier most likely takes next: the one big button on a parcel. */
const PRIMARY: Partial<Record<ShipmentStatus, ShipmentStatus>> = {
  NEW: "PICKED_UP", CONFIRMED: "PICKED_UP", PICKED_UP: "AT_WAREHOUSE", AT_WAREHOUSE: "OUT_FOR_DELIVERY", OUT_FOR_DELIVERY: "DELIVERED",
  FAILED_ATTEMPT: "DELIVERED", POSTPONED: "OUT_FOR_DELIVERY", ON_HOLD: "AT_WAREHOUSE", REFUSED: "RETURNING", RETURNING: "RETURNED",
};
/** Null when the parcel is closed. */
export const courierPrimaryStatus = (from: ShipmentStatus, pickedUp = true): ShipmentStatus | null => (from === "ON_HOLD" && !pickedUp ? "PICKED_UP" : PRIMARY[from] ?? null);

/**
 * The steps that take a parcel to `to`, or null when the courier cannot. At a failed delivery the courier is back at the door:
 * the parcel goes out again and is closed in one go.
 */
export function courierSteps(from: ShipmentStatus, to: ShipmentStatus, pickedUp = true): ShipmentStatus[] | null {
  if (courierNextStatuses(from, pickedUp).includes(to)) return [to];
  if (from === "FAILED_ATTEMPT" && courierNextStatuses("OUT_FOR_DELIVERY").includes(to)) return ["OUT_FOR_DELIVERY", to];
  return null;
}

/** COD the courier takes if the parcel is delivered now, also on a second try, bani. */
export function codAtDoor(status: ShipmentStatus, codAmount: number, paid: number): number {
  return courierSection(status) === "deliver" ? Math.max(0, codAmount - paid) : 0;
}

/**
 * What a courier does with several parcels at once: at a client, loading the van, unloading it.
 * A target equal to the status is a parcel moved without a new step.
 */
export const BATCHES = {
  visit: { NEW: "PICKED_UP", CONFIRMED: "PICKED_UP", RETURNING: "RETURNED" },
  // A return is only taken along: it changes when it is given back to the client.
  load: { AT_WAREHOUSE: "OUT_FOR_DELIVERY", POSTPONED: "OUT_FOR_DELIVERY", RETURNING: "RETURNING" },
  // A refused parcel left at the warehouse waits there to go back to its sender; a failed or postponed one waits for its next day.
  unload: { PICKED_UP: "AT_WAREHOUSE", REFUSED: "RETURNING", FAILED_ATTEMPT: "AT_WAREHOUSE", POSTPONED: "AT_WAREHOUSE" },
} satisfies Record<string, Partial<Record<ShipmentStatus, ShipmentStatus>>>;
export type Batch = keyof typeof BATCHES;

export const isBatch = (v: unknown): v is Batch => typeof v === "string" && Object.hasOwn(BATCHES, v);

export function batchTarget(batch: Batch, from: ShipmentStatus): ShipmentStatus | null {
  return (BATCHES[batch] as Partial<Record<ShipmentStatus, ShipmentStatus>>)[from] ?? null;
}

/** The tab of the courier app where a parcel is listed. */
export type CourierTab = "deliver" | "pickups" | "depot";
export const TAB_PATH: Record<CourierTab, string> = { deliver: "/courier", pickups: "/courier/pickups", depot: "/courier/depot" };
export function courierTab(status: ShipmentStatus): CourierTab {
  if (batchTarget("visit", status)) return "pickups";
  return courierSection(status) === "deliver" ? "deliver" : "depot";
}

export const COURIER_SECTIONS = ["deliver", "pickup", "withMe", "other"] as const;
export type CourierSection = (typeof COURIER_SECTIONS)[number];

/** Which part of the daily list a parcel belongs to. */
export function courierSection(status: ShipmentStatus): CourierSection {
  if (status === "OUT_FOR_DELIVERY" || status === "FAILED_ATTEMPT") return "deliver";
  if (status === "NEW" || status === "CONFIRMED") return "pickup";
  if (status === "PICKED_UP" || status === "AT_WAREHOUSE") return "withMe";
  return "other";
}
