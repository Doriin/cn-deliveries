import type { ShipmentStatus, ShipmentType } from "@prisma/client";
import { canChange, orderInput, type KeptByOffice, type PortalOrder } from "./portal";
import type { ShipmentInput } from "./shipments";
import { FINAL_STATUSES } from "./status";

/**
 * Orders that change where they came from (the client's Google Sheet, their online shop) after they reached us. Pure rules:
 * the sync and the shop API read and save. Until pickup the order follows its source; after it, the office is told and decides.
 */

/** What a source says about an order. */
export type SourceInput = {
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  recipientLocality: string | null;
  weightGrams: number;
  pieces: number;
  codAmount: number;
  type: ShipmentType;
  contents: string | null;
  desiredDate: Date | null;
  notes: string | null;
  /** Only shops send these two. */
  backupPhone?: string | null;
  senderAddress?: string | null;
};

/** The order fields a source can give, in the order they are compared. */
export const SOURCE_FIELDS = [
  "recipientName", "recipientPhone", "backupPhone", "recipientAddress", "recipientLocality", "senderAddress", "weightGrams", "pieces", "codAmount", "type", "contents", "desiredDate", "notes",
] as const satisfies readonly (keyof SourceInput)[];

export type SourceField = (typeof SOURCE_FIELDS)[number];

/** The source's values as kept on the order (JSON): days as YYYY-MM-DD, only the fields it gives. */
export type SourceSnapshot = Partial<Record<SourceField, string | number | null>>;

export function snapshot(input: SourceInput): SourceSnapshot {
  const out: SourceSnapshot = {};
  for (const f of SOURCE_FIELDS) {
    const v = input[f];
    if (v !== undefined) out[f] = v instanceof Date ? v.toISOString().slice(0, 10) : v;
  }
  return out;
}

/** The fields the source gives that differ from what was kept on the order. None while nothing was kept (orders from before this). */
export function changedFields(before: unknown, after: SourceSnapshot): SourceField[] {
  if (!before || typeof before !== "object") return [];
  const kept = before as SourceSnapshot;
  return SOURCE_FIELDS.filter((f) => f in after && (kept[f] ?? null) !== after[f]);
}

/** Apply a change while the parcel is still with the client; once picked up, only tell the office. Finished orders stay as they are. */
export function sourceAction(status: ShipmentStatus, changed: readonly SourceField[]): "none" | "apply" | "flag" {
  if (changed.length === 0 || FINAL_STATUSES.includes(status)) return "none";
  return canChange(status) ? "apply" : "flag";
}

type CurrentOrder = KeptByOffice & PortalOrder & { clientId: string };

/** The order with the changes made at its source, ready to save: only the changed fields come from there. */
export function withSourceChanges(current: CurrentOrder, after: SourceInput, changed: readonly SourceField[]): ShipmentInput {
  const pick = <K extends SourceField>(k: K) => (changed.includes(k) ? after[k] : current[k]) as PortalOrder[K];
  const o: PortalOrder = {
    senderAddress: pick("senderAddress"),
    backupPhone: pick("backupPhone"),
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
