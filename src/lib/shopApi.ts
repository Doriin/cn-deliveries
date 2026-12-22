import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { ShipmentStatus, ShopPlatform } from "@prisma/client";
import en from "../../messages/en.json";
import ro from "../../messages/ro.json";
import ru from "../../messages/ru.json";
import { isDay, calendarDate } from "./dates";
import { checkOrder, type PortalOrder } from "./portal";
import { normalizePhone } from "./text";
import { trackPath } from "./trackLink";

/** The API that online shops (plugins, the Shopify app, a client's own code) use to send orders. Pure rules. */

export const KEY_PREFIX = "cnd_";

export function newApiKey(): { key: string; hash: string; hint: string } {
  const key = KEY_PREFIX + randomBytes(20).toString("hex");
  return { key, hash: hashKey(key), hint: key.slice(0, KEY_PREFIX.length + 6) };
}

export const hashKey = (key: string): string => createHash("sha256").update(key).digest("hex");

export const newWebhookSecret = (): string => "whsec_" + randomBytes(32).toString("hex");

/** The key from `Authorization: Bearer <key>`. */
export function bearerKey(header: string | null): string | null {
  const m = header?.match(/^Bearer\s+(cnd_[0-9a-f]{40})\s*$/i);
  return m ? m[1]!.toLowerCase() : null;
}

export const PLATFORMS: Record<string, ShopPlatform> = {
  woocommerce: "WOOCOMMERCE",
  prestashop: "PRESTASHOP",
  opencart: "OPENCART",
  shopify: "SHOPIFY",
  custom: "CUSTOM",
};

export const platformSlug = (p: ShopPlatform): string => p.toLowerCase();

/** An address the shop gave us, kept only when it is a plain http(s) URL. */
export function cleanUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The shop's address without scheme, "www." or trailing slash, to tell one shop from another. */
export function shopKey(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return (u.host.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "")).toLowerCase();
  } catch {
    return null;
  }
}

export type ApiError = { code: string; field?: string };

const MAX_TEXT = 500;

function text(v: unknown, field: string, required: boolean): string | null | ApiError {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) return required ? { code: "requiredFields", field } : null;
  if (typeof v === "number") v = String(v);
  if (typeof v !== "string") return { code: "requiredFields", field };
  const t = v.trim().replace(/\s+/g, " ");
  return t.length > MAX_TEXT ? { code: "textTooLong", field } : t;
}

const isError = (v: unknown): v is ApiError => typeof v === "object" && v !== null && "code" in v;

/** Whole bani from an amount in MDL (a number, or a string such as "850.50"). */
function bani(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return 0;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".").trim()) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/** `at`: when the shop last changed it (ISO), where messages can arrive in another order than they were sent. */
export type ShopOrder = { order: PortalOrder; externalRef: string; externalNumber: string | null; pickupAddress: string | null; at?: string };

/** A shop's order (`/api/v1/shipments`), checked the way a client's own order is. `before`: the delivery date it already had. */
export function parseShopOrder(body: unknown, today: string, before: Date | null = null): ShopOrder | ApiError {
  if (typeof body !== "object" || body === null) return { code: "invalidJson" };
  const b = body as Record<string, unknown>;
  const r = (typeof b.recipient === "object" && b.recipient ? b.recipient : {}) as Record<string, unknown>;
  const p = (typeof b.parcel === "object" && b.parcel ? b.parcel : {}) as Record<string, unknown>;

  const fields = {
    externalRef: text(b.externalRef, "externalRef", true),
    externalNumber: text(b.externalNumber, "externalNumber", false),
    name: text(r.name, "recipient.name", true),
    phone: text(r.phone, "recipient.phone", true),
    backupPhone: text(r.backupPhone, "recipient.backupPhone", false),
    locality: text(r.locality, "recipient.locality", true),
    address: text(r.address, "recipient.address", true),
    contents: text(p.contents, "parcel.contents", false),
    notes: text(b.notes, "notes", false),
    pickupAddress: text(b.pickupAddress, "pickupAddress", false),
  };
  for (const v of Object.values(fields)) if (isError(v)) return v;
  const f = fields as { [K in keyof typeof fields]: string | null };
  if (f.externalRef!.length > 100) return { code: "textTooLong", field: "externalRef" };

  const currency = typeof b.currency === "string" && b.currency.trim() ? b.currency.trim().toUpperCase() : "MDL";
  const codAmount = bani(b.codAmount);
  if (codAmount === null) return { code: "invalidAmount", field: "codAmount" };
  if (codAmount > 0 && currency !== "MDL") return { code: "currencyNotMdl", field: "currency" };

  const kg = p.weightKg === undefined || p.weightKg === null || p.weightKg === "" ? 0 : Number(p.weightKg);
  if (!Number.isFinite(kg) || kg < 0) return { code: "invalidWeight", field: "parcel.weightKg" };
  const pieces = p.pieces === undefined || p.pieces === null ? 1 : Number(p.pieces);
  if (!Number.isInteger(pieces)) return { code: "invalidPieces", field: "parcel.pieces" };
  const type = p.type === undefined || p.type === null ? "PARCEL" : p.type;
  if (type !== "PARCEL" && type !== "DOCUMENTS") return { code: "requiredFields", field: "parcel.type" };

  let desiredDate: Date | null = null;
  if (b.desiredDate !== undefined && b.desiredDate !== null && b.desiredDate !== "") {
    if (typeof b.desiredDate !== "string" || !isDay(b.desiredDate)) return { code: "invalidDate", field: "desiredDate" };
    desiredDate = calendarDate(b.desiredDate);
  }

  const order: PortalOrder = {
    senderAddress: f.pickupAddress,
    recipientName: f.name!,
    recipientPhone: normalizePhone(f.phone!),
    backupPhone: f.backupPhone && normalizePhone(f.backupPhone),
    recipientAddress: f.address!,
    recipientLocality: f.locality,
    weightGrams: Math.round(kg * 1000),
    pieces,
    type,
    contents: f.contents,
    codAmount,
    desiredDate,
    notes: f.notes,
  };
  const err = checkOrder(order, today, before);
  if (err) return { code: err, field: FIELD_OF[err] };
  return { order, externalRef: f.externalRef!, externalNumber: f.externalNumber, pickupAddress: f.pickupAddress };
}

const FIELD_OF: Record<string, string> = {
  invalidPhone: "recipient.phone",
  weightTooHigh: "parcel.weightKg",
  codTooHigh: "codAmount",
  invalidPieces: "parcel.pieces",
  invalidDate: "desiredDate",
};

type Labels = { ro: string; ru: string; en: string };
const MESSAGES = { ro, ru, en };

function labels(group: "status" | "reason", key: string): Labels {
  const pick = (m: (typeof MESSAGES)["en"]) => (m[group] as Record<string, string>)[key] ?? key;
  return { ro: pick(MESSAGES.ro as typeof en), ru: pick(MESSAGES.ru as typeof en), en: pick(MESSAGES.en) };
}

/** The English text of an error key, for the API's answers. */
export const errorMessage = (code: string): string => (en.errors as Record<string, string>)[code] ?? code;

export type ApiShipmentRow = {
  id: string;
  trackingNo: string;
  trackKey: string;
  externalRef: string | null;
  status: ShipmentStatus;
  statusReason: string | null;
  codAmount: number;
  deliveryFee: number;
  zoneId: string | null;
  feeOverridden: boolean;
  deliveredAt: Date | null;
  updatedAt: Date;
  receivedBy: string | null;
};

/** What the API answers about a shipment, and what it sends to the shop when the status changes. */
export function apiShipment(s: ApiShipmentRow, baseUrl: string) {
  return {
    id: s.id,
    trackingNo: s.trackingNo,
    trackingUrl: `${baseUrl}${trackPath(s)}`,
    externalRef: s.externalRef,
    status: s.status,
    statusLabel: labels("status", s.status),
    reason: s.statusReason,
    reasonLabel: s.statusReason ? labels("reason", s.statusReason) : null,
    codAmount: s.codAmount / 100,
    deliveryFee: s.zoneId || s.feeOverridden ? s.deliveryFee / 100 : null,
    deliveredAt: s.deliveredAt?.toISOString() ?? null,
    receivedBy: s.status === "DELIVERED" ? s.receivedBy : null,
    updatedAt: s.updatedAt.toISOString(),
  };
}

/** `X-CN-Signature` for a status sent to a shop: HMAC-SHA256 of `timestamp.body`. */
export const signPush = (secret: string, timestamp: number, body: string): string =>
  "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Minutes to wait before trying a shop again after `tries` failures; null once it is time to give up (about a day). */
export function pushDelay(tries: number): number | null {
  const steps = [1, 5, 15, 60, 180, 360, 720];
  return tries >= 1 && tries <= steps.length ? steps[tries - 1]! : null;
}

/**
 * This TMS's public address: `PUBLIC_URL`. Only on a dev machine without it, the address the request came to; on the live
 * server the request's Host headers are never trusted (anyone can send them, and these links reach shops and labels).
 */
export function baseUrl(h: { get(name: string): string | null }): string {
  const env = process.env.PUBLIC_URL?.replace(/\/+$/, "");
  if (env) return env;
  if (process.env.NODE_ENV === "production") throw new Error("PUBLIC_URL is not set");
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"}`;
}
