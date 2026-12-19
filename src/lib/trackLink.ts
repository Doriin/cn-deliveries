import { timingSafeEqual } from "node:crypto";
import { LOGIN_WINDOW_MS } from "./passwords";

/**
 * The public tracking page. Tracking numbers follow each other (CN-261219-0001, 0002…), so the number alone shows nothing:
 * links we hand out (label QR, the shop's "track your parcel", the portal) carry the parcel's random `trackKey`;
 * someone who only has the number types the last 4 digits of the recipient's phone.
 */

export const trackPath = (s: { trackingNo: string; trackKey: string }) => `/track/${encodeURIComponent(s.trackingNo)}?k=${s.trackKey}`;

export function sameKey(typed: string | string[] | undefined | null, key: string): boolean {
  if (typeof typed !== "string" || typed.length !== key.length) return false;
  return timingSafeEqual(Buffer.from(typed.toLowerCase()), Buffer.from(key));
}

/** True when `typed` is the last 4 digits of one of the phones. */
export function phoneEndMatches(typed: string, phones: (string | null | undefined)[]): boolean {
  const end = typed.replace(/\D/g, "");
  if (end.length !== 4) return false;
  return phones.some((p) => {
    const digits = p?.replace(/\D/g, "") ?? "";
    return digits.length >= 4 && digits.slice(-4) === end;
  });
}

/** Wrong endings allowed in 15 minutes: for one parcel, and from one address. */
export const TRACK_WINDOW_MS = LOGIN_WINDOW_MS;
export const MAX_CHECKS_PER_PARCEL = 5;
export const MAX_CHECKS_PER_IP = 20;
