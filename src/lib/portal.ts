import type { FeeMode, ShipmentSource, ShipmentStatus, ShipmentType } from "@prisma/client";
import { FINAL_STATUSES } from "./status";
import { normalizeLocality, normalizePhone } from "./text";
import type { ShipmentInput } from "./shipments";

/** The client portal: what a client may do with their own orders. Pure rules. */

/** A client can change or cancel an order until the courier picks the parcel up. */
export const CLIENT_CAN_CHANGE: ShipmentStatus[] = ["NEW", "CONFIRMED"];
export const canChange = (status: ShipmentStatus): boolean => CLIENT_CAN_CHANGE.includes(status);

/** The backup phone can still help while the parcel is on its way to the recipient, also after pickup. */
export const canSetBackupPhone = (status: ShipmentStatus): boolean => !FINAL_STATUSES.includes(status) && status !== "REFUSED" && status !== "RETURNING";

/** A whole Moldovan number, or a foreign one written with "+" and its country code. */
export const looksLikePhone = (phone: string): boolean => {
  const p = normalizePhone(phone);
  if (p.length > 40) return false;
  if (/^\+373 [1-9]\d \d{3} \d{3}$/.test(p)) return true;
  const digits = p.replace(/\D/g, "").length;
  return /^\+[1-9]/.test(p) && !p.startsWith("+373") && /^\+[\d\s().-]+$/.test(p) && digits >= 7 && digits <= 15;
};

/** What a client fills in. Amounts in bani. */
export type PortalOrder = {
  senderAddress: string | null;
  recipientName: string;
  recipientPhone: string;
  /** Called when the recipient does not answer. */
  backupPhone: string | null;
  recipientAddress: string;
  recipientLocality: string | null;
  weightGrams: number;
  pieces: number;
  type: ShipmentType;
  contents: string | null;
  codAmount: number;
  desiredDate: Date | null;
  notes: string | null;
};

/** The parts of a saved order that the office decides. */
export type KeptByOffice = {
  source: ShipmentSource;
  senderName: string | null;
  senderPhone: string | null;
  recipientLocality: string | null;
  weightGrams: number;
  zoneId: string | null;
  feeOverridden: boolean;
  deliveryFee: number;
  feeMode: FeeMode;
  courierId: string | null;
  notes: string | null;
};

/**
 * A client's order ready to save (`current`: the order being changed). The zone and the price come from the locality; a zone
 * or price set by the office holds only while the place and weight it was set for stay the same.
 */
export function orderInput(clientId: string, o: PortalOrder, current: KeptByOffice | null): ShipmentInput {
  const samePlace = !!current && normalizeLocality(current.recipientLocality ?? "") === normalizeLocality(o.recipientLocality ?? "");
  const samePrice = samePlace && current.feeOverridden && current.weightGrams === o.weightGrams;
  return {
    ...o,
    clientId,
    senderName: current?.senderName ?? null,
    senderPhone: current?.senderPhone ?? null,
    zoneId: samePlace ? current.zoneId : null,
    feeOverride: samePrice ? current.deliveryFee : null,
    feeMode: current?.feeMode ?? null,
    courierId: current?.courierId ?? null,
    // On an order entered by the office the notes are the office's own.
    notes: current?.source === "MANUAL" ? current.notes : o.notes,
  };
}

/** Upper limits of an order, also for the office: bani, grams, pieces, characters per text. */
export const MAX = { cod: 100_000_000, fee: 10_000_000, weight: 1_000_000, pieces: 999, text: 500 };

/** Whether a client's order can be saved. `before`: the delivery date it already had. Returns an error key or null. */
export function checkOrder(o: PortalOrder, today: string, before: Date | null = null): string | null {
  if (!o.recipientName || !o.recipientPhone || !o.recipientAddress || !o.recipientLocality) return "requiredFields";
  if (o.type !== "PARCEL" && o.type !== "DOCUMENTS") return "requiredFields";
  if (!looksLikePhone(o.recipientPhone) || (o.backupPhone && !looksLikePhone(o.backupPhone))) return "invalidPhone";
  if (Object.values(o).some((v) => typeof v === "string" && v.length > MAX.text)) return "textTooLong";
  if (o.weightGrams > MAX.weight) return "invalidWeight";
  if (o.codAmount > MAX.cod) return "invalidAmount";
  if (o.pieces < 1 || o.pieces > MAX.pieces) return "invalidPieces";
  const day = o.desiredDate?.toISOString().slice(0, 10);
  if (day && day < today && day !== before?.toISOString().slice(0, 10)) return "invalidDate";
  return null;
}
