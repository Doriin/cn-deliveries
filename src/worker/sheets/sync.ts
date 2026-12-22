import fs from "node:fs";
import { google, type sheets_v4 } from "googleapis";
import { Prisma, type Client } from "@prisma/client";
import { db } from "@/lib/db";
import { chargedFees } from "@/lib/clientAccounts";
import { canChange } from "@/lib/portal";
import { createShipment, updateShipment } from "@/lib/shipments";
import { headersFor, OUTPUT_FIELDS, type SheetField } from "@/lib/sheetColumns";
import { changedFields, snapshot, sourceAction, withSourceChanges, type SourceSnapshot } from "@/lib/sourceChanges";
import { FINAL_STATUSES } from "@/lib/status";
import ro from "../../../messages/ro.json";
import { rowMatch } from "./changes";
import { buildHeaderIndex, colLetter, parseRow, sheetRepeats, type HeaderIndex } from "./map";

export type SyncResult = { imported: number; updated: number; errors: number; message?: string };

let cached: sheets_v4.Sheets | null = null;

export function sheetsConfigured(): boolean {
  const p = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  return !!p && fs.existsSync(p);
}

export function serviceAccountEmail(): string | null {
  try {
    return JSON.parse(fs.readFileSync(process.env.GOOGLE_SERVICE_ACCOUNT_JSON!, "utf8")).client_email ?? null;
  } catch {
    return null;
  }
}

function sheetsApi(): sheets_v4.Sheets {
  if (cached) return cached;
  if (!sheetsConfigured()) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not set or the file does not exist");
  const auth = new google.auth.GoogleAuth({
    keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  cached = google.sheets({ version: "v4", auth });
  return cached;
}

const STATUS_RO = ro.status as Record<string, string>;
const REASON_RO = ro.reason as Record<string, string>;
const SHEET_ERR_RO = ro.sheetErrors as Record<string, string>;

const q = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

function fmtDate(d: Date) {
  return d.toLocaleString("ro-MD", { timeZone: "Europe/Chisinau", dateStyle: "short", timeStyle: "short" });
}

/** Bookkeeping on an order: nothing the office sees on the order changed, so its updatedAt stays (no false "changed meanwhile"). */
const keep = (s: { id: string; updatedAt: Date }, data: Prisma.ShipmentUpdateInput) =>
  db.shipment.update({ where: { id: s.id }, data: { ...data, updatedAt: s.updatedAt } });

type RowAt = { rowNumber: number; row: string[] };

/**
 * The client's open orders against their rows now. Until pickup a changed row changes the order (written in its history);
 * after pickup, or when a change cannot be saved, the office is told on the order and the homepage. A row that disappears
 * never cancels: before pickup the office is told. Returns the note to write on rows, as { row number: key under sheetErrors }.
 */
async function followSheet(clientId: string, idx: HeaderIndex, rows: Map<string, RowAt>): Promise<Map<number, string>> {
  const notes = new Map<number, string>();
  const orders = await db.shipment.findMany({ where: { clientId, source: "SHEET", OR: [{ status: { notIn: FINAL_STATUSES } }, { sheetIssue: { not: null } }] } });
  for (const s of orders) {
    let issue = s.sheetIssue;
    if (FINAL_STATUSES.includes(s.status)) {
      if (issue) await keep(s, { sheetIssue: null, sheetPending: Prisma.DbNull });
      continue;
    }
    const loc = rows.get(s.trackingNo);
    // Imported before phones were checked, or corrected here by the office: the row's other changes still count.
    const kept = s.sheetInput as SourceSnapshot | null;
    const parsed = loc ? parseRow(loc.row, idx, loc.rowNumber, (phone) => !kept || kept.recipientPhone === phone) : null;
    if (!loc || !parsed || parsed.kind === "empty") {
      if (canChange(s.status) && !issue) await keep(s, { sheetIssue: "REMOVED" });
      else if (!canChange(s.status) && issue === "REMOVED") await keep(s, { sheetIssue: null });
      continue;
    }
    if (issue === "REMOVED" || issue === "KEPT") {
      await keep(s, { sheetIssue: null });
      issue = null;
    }
    if (parsed.kind === "error") {
      notes.set(loc.rowNumber, parsed.error);
      continue;
    }
    const snap = snapshot(parsed.row.input);
    if (s.sheetInput === null) {
      // Imported before rows were kept on their orders: compared from now on.
      await keep(s, { sheetInput: snap });
      continue;
    }
    const changed = changedFields(s.sheetInput, snap);
    const action = sourceAction(s.status, changed);
    if (action === "none") {
      if (issue === "CHANGED") await keep(s, { sheetIssue: null, sheetPending: Prisma.DbNull });
      continue;
    }
    if (action === "apply") {
      try {
        await updateShipment(
          s.id,
          (current) => {
            if (!canChange(current.status)) throw new Error("picked up meanwhile");
            return withSourceChanges(current, parsed.row.input, changed);
          },
          null,
          null,
          { kind: "SHEET", data: { sheetInput: snap, sheetIssue: null, sheetPending: Prisma.DbNull } },
        );
        continue;
      } catch (e) {
        console.error(`[sheets] ${s.trackingNo}: change from the sheet not applied:`, e instanceof Error ? e.message : e);
      }
    }
    notes.set(loc.rowNumber, action === "apply" ? "change_not_applied" : "changed_after_pickup");
    if (issue !== "CHANGED" || JSON.stringify(s.sheetPending) !== JSON.stringify(snap)) await keep(s, { sheetIssue: "CHANGED", sheetPending: snap });
  }
  return notes;
}

/** Imports new rows from the client's sheet and writes tracking no./status/fee back. */
export async function syncClient(client: Client): Promise<SyncResult> {
  const api = sheetsApi();
  const spreadsheetId = client.sheetId!;
  let tab = client.sheetTab;
  if (!tab) {
    const meta = await api.spreadsheets.get({ spreadsheetId, fields: "sheets.properties.title" });
    tab = meta.data.sheets?.[0]?.properties?.title ?? "Sheet1";
  }
  const res = await api.spreadsheets.values.get({ spreadsheetId, range: q(tab), valueRenderOption: "FORMATTED_VALUE" });
  const values = (res.data.values ?? []) as string[][];
  if (values.length === 0) return { imported: 0, updated: 0, errors: 0, message: "empty sheet" };

  const headers = headersFor(client.columnMap);
  const headerRow = [...values[0]];
  let idx = buildHeaderIndex(headerRow, headers);
  const writes: sheets_v4.Schema$ValueRange[] = [];

  // Add any missing CN output columns at the end of the header row.
  const missing = OUTPUT_FIELDS.filter((f) => idx[f] === undefined);
  if (missing.length) {
    for (const f of missing) headerRow.push(headers[f]);
    writes.push({ range: `${q(tab)}!A1:${colLetter(headerRow.length - 1)}1`, values: [headerRow] });
    idx = buildHeaderIndex(headerRow, headers);
  }
  const cell = (f: SheetField, rowNumber: number) => `${q(tab)}!${colLetter(idx[f]!)}${rowNumber}`;
  const put = (f: SheetField, rowNumber: number, v: string, current?: string) => {
    if ((current ?? "") !== v) writes.push({ range: cell(f, rowNumber), values: [[v]] });
  };

  let imported = 0;
  let errors = 0;
  const rowByTracking = new Map<string, RowAt>();
  const tracked: (RowAt & { note: string })[] = [];
  const fail = (rowNumber: number, error: string, note: string) => {
    errors++;
    put("tmsNote", rowNumber, SHEET_ERR_RO[error] ?? error, note);
  };
  const repeats = sheetRepeats(values.slice(1), idx);

  // Rows that already have a tracking number first, so a new row can tell it repeats one of them wherever it stands.
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const rowNumber = i + 1;
    const existing = String(row[idx.trackingNo!] ?? "").trim();
    if (!existing) continue;
    const note = String(row[idx.tmsNote!] ?? "");
    const repeat = repeats.get(rowNumber);
    if (repeat) {
      fail(rowNumber, repeat, note);
      continue;
    }
    rowByTracking.set(existing, { rowNumber, row });
    tracked.push({ rowNumber, row, note });
  }

  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const rowNumber = i + 1;
    if (String(row[idx.trackingNo!] ?? "").trim()) continue;
    const note = String(row[idx.tmsNote!] ?? "");
    const r = parseRow(row, idx, rowNumber);
    if (r.kind === "empty") continue;
    const repeat = repeats.get(rowNumber);
    if (repeat) {
      fail(rowNumber, repeat, note);
      continue;
    }
    if (r.kind === "error") {
      fail(rowNumber, r.error, note);
      continue;
    }
    // One row that cannot be saved must not stop the others.
    try {
      // The unique (clientId, sheetRowKey) protects against duplicates if a previous write-back failed.
      let s = await db.shipment.findUnique({ where: { clientId_sheetRowKey: { clientId: client.id, sheetRowKey: r.row.rowKey } } });
      const match = rowMatch(s && { status: s.status, trackingInSheet: rowByTracking.has(s.trackingNo) });
      if (match === "duplicate") {
        fail(rowNumber, "duplicate_order", note);
        continue;
      }
      if (match === "replace") {
        // The key belonged to a finished order (rows cleared, order numbers starting over): this row is a new order.
        await keep(s!, { sheetRowKey: null });
        s = null;
      }
      const created = !s;
      if (!s) {
        s = await createShipment({ ...r.row.input, clientId: client.id }, { source: "SHEET", sheetRowKey: r.row.rowKey });
        imported++;
      }
      put("trackingNo", rowNumber, s.trackingNo);
      put("tmsNote", rowNumber, "", note);
      rowByTracking.set(s.trackingNo, { rowNumber, row });
      await db.shipment.update({ where: { id: s.id }, data: { sheetNeedsSync: true, ...(created && { sheetInput: snapshot(r.row.input) }) } });
    } catch (e) {
      console.error(`[sheets] ${client.name}, row ${rowNumber}:`, e);
      fail(rowNumber, "save_failed", note);
    }
  }

  // Rows that already had a tracking number: changes since import, rows gone, and the note each row gets.
  const notes = await followSheet(client.id, idx, rowByTracking);
  for (const r of tracked) {
    const key = notes.get(r.rowNumber);
    // A change the office has to look at is shown on the order, not counted as a sync error.
    if (key && !key.startsWith("change")) errors++;
    put("tmsNote", r.rowNumber, key ? (SHEET_ERR_RO[key] ?? key) : "", r.note);
  }

  // Write back the status of shipments that changed.
  const pending = await db.shipment.findMany({ where: { clientId: client.id, source: "SHEET", sheetNeedsSync: true } });
  let updated = 0;
  const synced: { id: string; updatedAt: Date }[] = [];
  for (const s of pending) {
    const loc = rowByTracking.get(s.trackingNo);
    if (!loc) continue;
    const status = STATUS_RO[s.status] + (s.statusReason ? ` (${REASON_RO[s.statusReason] ?? s.statusReason})` : "");
    put("status", loc.rowNumber, status, loc.row[idx.status!]);
    put("statusDate", loc.rowNumber, fmtDate(s.updatedAt), loc.row[idx.statusDate!]);
    synced.push({ id: s.id, updatedAt: s.updatedAt });
    updated++;
  }

  // Fees are checked on every order, not only the changed ones: reaching the monthly volume lowers earlier orders too.
  const orders = await db.shipment.findMany({
    where: { clientId: client.id, source: "SHEET" },
    select: { id: true, clientId: true, trackingNo: true, status: true, deliveryFee: true, volumeFee: true },
  });
  const fees = await chargedFees(orders);
  for (const s of orders) {
    const loc = rowByTracking.get(s.trackingNo);
    if (loc) put("fee", loc.rowNumber, String(fees.get(s.id)! / 100), loc.row[idx.fee!]);
  }

  if (writes.length) {
    await api.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: "RAW", data: writes } });
  }
  // An order that changed while the sheet was being written stays queued for the next sync. Its updatedAt is kept: the
  // flag is bookkeeping, not a change to the order.
  for (const s of synced) {
    await db.shipment.updateMany({ where: { id: s.id, updatedAt: s.updatedAt }, data: { sheetNeedsSync: false, updatedAt: s.updatedAt } });
  }
  return { imported, updated, errors };
}

export async function syncClientLogged(client: Client): Promise<SyncResult> {
  const log = await db.sheetSyncLog.create({ data: { clientId: client.id } });
  try {
    const r = await syncClient(client);
    await db.sheetSyncLog.update({ where: { id: log.id }, data: { ...r, finishedAt: new Date() } });
    await db.client.update({ where: { id: client.id }, data: { lastSyncedAt: new Date() } });
    return r;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.sheetSyncLog.update({ where: { id: log.id }, data: { errors: 1, message: message.slice(0, 500), finishedAt: new Date() } });
    return { imported: 0, updated: 0, errors: 1, message };
  }
}

export async function syncAll(): Promise<void> {
  const clients = await db.client.findMany({ where: { active: true, sheetSyncEnabled: true, sheetId: { not: null } } });
  for (const c of clients) {
    const r = await syncClientLogged(c);
    console.log(`[sheets] ${c.name}: +${r.imported} imported, ${r.updated} updated, ${r.errors} errors${r.message ? ` — ${r.message}` : ""}`);
  }
}
