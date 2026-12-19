import type { ShipmentStatus } from "@prisma/client";
import { canChange, orderInput, type KeptByOffice, type PortalOrder } from "@/lib/portal";
import type { ShipmentInput } from "@/lib/shipments";
import { FINAL_STATUSES } from "@/lib/status";
import type { ParsedRow } from "./map";

/**
 * Rows of a client's sheet that change after their order was imported. Pure rules: the sync reads and saves.
 * Until pickup the order follows the sheet; after it, the office is told and decides. A row that disappears never cancels.
 */

export type SheetInput = ParsedRow["input"];

/** The order fields a sheet row gives, in the order they are compared. */
export const SHEET_INPUT_FIELDS = [
  "recipientName", "recipientPhone", "recipientAddress", "recipientLocality", "weightGrams", "pieces", "codAmount", "type", "contents", "desiredDate", "notes",
] as const satisfies readonly (keyof SheetInput)[];

export type SheetInputField = (typeof SHEET_INPUT_FIELDS)[number];

/** A row's values as kept on its order (JSON): days as YYYY-MM-DD. */
export type SheetSnapshot = Record<SheetInputField, string | number | null>;

export function snapshot(input: SheetInput): SheetSnapshot {
  const out = {} as SheetSnapshot;
  for (const f of SHEET_INPUT_FIELDS) {
    const v = input[f];
    out[f] = v instanceof Date ? v.toISOString().slice(0, 10) : (v ?? null);
  }
  return out;
}

/** The fields that differ from what was kept on the order. None while nothing was kept (orders imported before this). */
export function changedFields(before: unknown, after: SheetSnapshot): SheetInputField[] {
  if (!before || typeof before !== "object") return [];
  const kept = before as Partial<SheetSnapshot>;
  return SHEET_INPUT_FIELDS.filter((f) => (kept[f] ?? null) !== after[f]);
}

/** Apply a change while the parcel is still with the client; once picked up, only tell the office. Finished orders stay as they are. */
export function sheetAction(status: ShipmentStatus, changed: readonly SheetInputField[]): "none" | "apply" | "flag" {
  if (changed.length === 0 || FINAL_STATUSES.includes(status)) return "none";
  return canChange(status) ? "apply" : "flag";
}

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

type CurrentOrder = KeptByOffice & PortalOrder & { clientId: string };

/** The order with the client's changes from the sheet, ready to save: only the changed fields come from the sheet. */
export function withSheetChanges(current: CurrentOrder, after: SheetInput, changed: readonly SheetInputField[]): ShipmentInput {
  const pick = <K extends SheetInputField>(k: K): SheetInput[K] => (changed.includes(k) ? after[k] : (current[k] as SheetInput[K]));
  const o: PortalOrder = {
    senderAddress: current.senderAddress,
    backupPhone: current.backupPhone,
    recipientName: pick("recipientName"),
    recipientPhone: pick("recipientPhone"),
    recipientAddress: pick("recipientAddress"),
    recipientLocality: pick("recipientLocality"),
    weightGrams: pick("weightGrams"),
    pieces: pick("pieces"),
    type: pick("type"),
    contents: pick("contents"),
    codAmount: pick("codAmount"),
    desiredDate: pick("desiredDate"),
    notes: pick("notes"),
  };
  return orderInput(current.clientId, o, current);
}
