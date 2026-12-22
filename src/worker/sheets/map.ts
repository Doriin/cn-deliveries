import type { ShipmentType } from "@prisma/client";
import { parseKg, parseMDL } from "@/lib/money";
import { looksLikePhone, MAX } from "@/lib/portal";
import type { SourceInput } from "@/lib/sourceChanges";
import { normalizeLocality, normalizePhone } from "@/lib/text";
import { INPUT_FIELDS, OUTPUT_FIELDS, REQUIRED_FIELDS, type SheetField } from "@/lib/sheetColumns";

export type HeaderIndex = Partial<Record<SheetField, number>>;

const norm = (s: string) => normalizeLocality(s).replace(/\s+/g, " ");

export function buildHeaderIndex(headerRow: string[], headers: Record<SheetField, string>): HeaderIndex {
  const idx: HeaderIndex = {};
  const cells = headerRow.map((h) => norm(String(h ?? "")));
  for (const f of [...INPUT_FIELDS, ...OUTPUT_FIELDS]) {
    const i = cells.indexOf(norm(headers[f]));
    if (i >= 0) idx[f] = i;
  }
  return idx;
}

/** 0 → A, 25 → Z, 26 → AA */
export function colLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** A calendar day, or null when there is no such day (31.02, month 13). */
function day(y: number, m: number, d: number): Date | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y < 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
}

export function parseSheetDate(v: string): Date | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return day(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/);
  if (m) return day(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}

/** A phone number typed into the COD column ("069123456", "+373 69 123 456"). */
const isPhone = (v: string) => /^(\+|0)[\d\s()-]{7,}$/.test(v.trim()) && v.replace(/\D/g, "").length >= 8;

function parseType(v: string): ShipmentType {
  return /^(doc|документ)/i.test(v.trim()) ? "DOCUMENTS" : "PARCEL";
}

export type ParsedRow = {
  rowKey: string;
  input: SourceInput;
};

/** Error keys are under `sheetErrors.` in messages. */
export type RowResult = { kind: "empty" } | { kind: "error"; error: string } | { kind: "ok"; row: ParsedRow };

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** `rowNumber` is 1-based sheet row. `known`: a phone nobody can call that the row's order already has, so it is not refused again. */
export function parseRow(row: string[], idx: HeaderIndex, rowNumber: number, known: (phone: string) => boolean = () => false): RowResult {
  const get = (f: SheetField) => (idx[f] === undefined ? "" : String(row[idx[f]!] ?? "").trim());
  const inputs = INPUT_FIELDS.map(get);
  if (inputs.every((v) => v === "")) return { kind: "empty" };
  for (const f of REQUIRED_FIELDS) if (!get(f)) return { kind: "error", error: `missing_${f}` };
  if (INPUT_FIELDS.some((f) => get(f).length > MAX.text)) return { kind: "error", error: "text_too_long" };
  const recipientPhone = normalizePhone(get("recipientPhone"));
  if (!looksLikePhone(recipientPhone) && !known(recipientPhone)) return { kind: "error", error: "invalid_phone" };
  const weightGrams = parseKg(get("weightKg"));
  if (weightGrams === null || weightGrams > MAX.weight) return { kind: "error", error: "invalid_weight" };
  if (isPhone(get("codAmount"))) return { kind: "error", error: "cod_is_phone" };
  const codAmount = parseMDL(get("codAmount"), Infinity);
  if (codAmount === null) return { kind: "error", error: "invalid_cod" };
  if (codAmount > MAX.cod) return { kind: "error", error: "cod_too_high" };
  const dateRaw = get("desiredDate");
  const desiredDate = dateRaw ? parseSheetDate(dateRaw) : null;
  if (dateRaw && !desiredDate) return { kind: "error", error: "invalid_date" };
  const pieces = parseInt(get("pieces"), 10);
  if (pieces > MAX.pieces) return { kind: "error", error: "invalid_pieces" };
  const orderRef = get("orderRef");
  const rowKey = orderRef
    ? `ref:${orderRef}`
    : `row:${rowNumber}:${hash([get("recipientName"), get("recipientPhone"), get("recipientAddress")].join("|"))}`;
  return {
    kind: "ok",
    row: {
      rowKey,
      input: {
        recipientName: get("recipientName"),
        recipientPhone,
        recipientAddress: get("recipientAddress"),
        recipientLocality: get("recipientLocality") || null,
        weightGrams,
        pieces: Number.isFinite(pieces) && pieces > 0 ? pieces : 1,
        codAmount,
        type: parseType(get("type")),
        contents: get("contents") || null,
        desiredDate,
        notes: [orderRef && `#${orderRef}`, get("notes")].filter(Boolean).join(" · ") || null,
      },
    },
  };
}

/**
 * Rows that repeat what another row of the sheet already has, as { row number: error key }. A tracking number belongs to
 * its first row. An order number belongs to the first row that has a tracking number for it, else to its first row; a row
 * without a tracking number that repeats it is not imported again. `rows`: the sheet below its header row.
 */
export function sheetRepeats(rows: string[][], idx: HeaderIndex): Map<number, string> {
  const cell = (row: string[], f: SheetField) => (idx[f] === undefined ? "" : String(row[idx[f]!] ?? "").trim());
  const out = new Map<number, string>();
  const tracking = new Set<string>();
  const orderOwner = new Map<string, number>();
  rows.forEach((row, i) => {
    const rowNumber = i + 2;
    const t = cell(row, "trackingNo");
    if (!t) return;
    if (tracking.has(t)) out.set(rowNumber, "duplicate_tracking");
    tracking.add(t);
    const ref = cell(row, "orderRef");
    if (ref && !orderOwner.has(ref)) orderOwner.set(ref, rowNumber);
  });
  rows.forEach((row, i) => {
    const rowNumber = i + 2;
    const ref = cell(row, "orderRef");
    if (!ref || cell(row, "trackingNo")) return;
    if (!orderOwner.has(ref)) orderOwner.set(ref, rowNumber);
    else out.set(rowNumber, "duplicate_order");
  });
  return out;
}
