import type { ShipmentStatus } from "@prisma/client";

/** After this many failed deliveries the office is asked whether to send the parcel back. */
export const STUCK_ATTEMPTS = 3;
/** Days in the depot without going out again before the office is asked. */
export const STUCK_DAYS = 5;

/**
 * Why a parcel waiting with us should probably go back to its sender, or null. Nothing goes back on its own: the office
 * sees it in "De rezolvat" with "Returnează la expeditor". `since`: when it reached its current status.
 */
export function stuckReason(p: { status: ShipmentStatus; attempts: number; since: Date }, now: Date): "attempts" | "days" | null {
  if (p.status !== "FAILED_ATTEMPT" && p.status !== "AT_WAREHOUSE") return null;
  if (p.attempts >= STUCK_ATTEMPTS) return "attempts";
  if (p.status === "AT_WAREHOUSE" && now.getTime() - p.since.getTime() >= STUCK_DAYS * 86_400_000) return "days";
  return null;
}
