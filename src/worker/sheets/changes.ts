import type { ShipmentStatus } from "@prisma/client";
import { FINAL_STATUSES } from "@/lib/status";

/**
 * A row without a tracking number whose key (order number, or row and recipient) is already on an order:
 * - "duplicate": that order's tracking number is still elsewhere in the sheet, so the row repeats it;
 * - "reuse": the order is open and its number is missing here (never written back, or cleared by mistake), so write it again;
 * - "replace": the order is finished, so the key is being used again (rows cleared, order numbers starting over): a new order.
 */
export function rowMatch(existing: { status: ShipmentStatus; trackingInSheet: boolean } | null): "create" | "reuse" | "duplicate" | "replace" {
  if (!existing) return "create";
  if (existing.trackingInSheet) return "duplicate";
  return FINAL_STATUSES.includes(existing.status) ? "replace" : "reuse";
}
