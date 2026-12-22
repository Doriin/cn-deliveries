import { Prisma, type ShipmentStatus } from "@prisma/client";
import { db } from "./db";
import { lateWhere } from "./late";
import { FINAL_STATUSES, PROBLEM_STATUSES, STATUSES } from "./status";
import { dayBounds, isDay, todayMD } from "./dates";

export type ShipmentFilters = { q?: string; status?: string; client?: string; courier?: string; from?: string; to?: string; page?: string };

/** Quick tabs on the shipments list. `status` param values. */
export const TABS = ["ACTIVE", "NEW", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "LATE", "PROBLEMS", "DONE_TODAY", "ALL"] as const;

export function statusWhere(status: string | undefined): Prisma.ShipmentWhereInput {
  switch (status) {
    case undefined:
    case "":
    case "ACTIVE":
      return { status: { notIn: FINAL_STATUSES } };
    case "ALL":
      return {};
    case "NEW":
      return { status: { in: ["NEW", "CONFIRMED"] } };
    case "LATE":
      return lateWhere(todayMD());
    case "PROBLEMS":
      return { status: { in: PROBLEM_STATUSES } };
    case "DONE_TODAY": {
      const { start, end } = dayBounds(todayMD());
      return { deliveredAt: { gte: start, lt: end } };
    }
    default:
      return STATUSES.includes(status as ShipmentStatus) ? { status: status as ShipmentStatus } : {};
  }
}

/** Quick tabs on a client's own orders. */
export const PORTAL_TABS = ["ACTIVE", "PROBLEMS", "DELIVERED", "RETURNED", "ALL"] as const;

/** For a client a parcel on its way back is a problem too, and so is a lost one until its compensation is in their account. */
export function portalTabWhere(tab: (typeof PORTAL_TABS)[number]): Prisma.ShipmentWhereInput {
  if (tab !== "PROBLEMS") return statusWhere(tab);
  return { OR: [{ status: { in: [...PROBLEM_STATUSES, "RETURNING"] } }, { status: "LOST", entries: { none: { kind: "COMPENSATION", reversalOfId: null, reversedBy: null } } }] };
}

/** Romanian letters with and without diacritics are searched alike; the database columns are folded with the same pairs. */
const RO_FROM = "ȘșŞşȚțŢţĂăÂâÎî";
const RO_TO = "ssssttttaaaaii";

export function foldRo(s: string): string {
  let out = "";
  for (const ch of s.normalize("NFC")) {
    const i = RO_FROM.indexOf(ch);
    out += i >= 0 ? RO_TO[i] : ch;
  }
  return out.toLowerCase();
}

export type SearchWord = {
  /** Folded, for names, addresses, localities, clients and shop order numbers. */
  text: string;
  /** Without dashes, for tracking numbers typed without them. */
  compact: string;
  /** For phones, compared by digits only; null when the word is not a piece of a phone number. */
  digits: string | null;
};

const numberish = (w: string) => /^[+\d().-]+$/.test(w) && /\d/.test(w);
const digitCount = (w: string) => w.replace(/\D/g, "").length;

/**
 * The words of a search; every one must match somewhere. Numbers typed in groups ("069 123 456", "CN 261201 0001") are
 * read as one word.
 */
export function searchWords(q: string): SearchWord[] {
  const tokens = q.trim().split(/\s+/).filter(Boolean);
  const words: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    let j = i;
    while (j + 1 < tokens.length && numberish(tokens[i]!) && numberish(tokens[j + 1]!)) j++;
    const run = tokens.slice(i, j + 1).join("");
    if (j > i && digitCount(run) >= 6) {
      words.push(run);
      i = j;
    } else words.push(tokens[i]!);
  }
  return words.map((w) => {
    let d = w.replace(/\D/g, "");
    if (!numberish(w) || d.length < 4) return { text: foldRo(w), compact: w.replace(/-/g, "").toUpperCase(), digits: null };
    d = d.replace(/^00/, "");
    // 069 123 456 is stored as +373 69 123 456.
    if (d.length >= 6 && d.startsWith("0")) d = d.slice(1);
    return { text: foldRo(w), compact: w.replace(/-/g, "").toUpperCase(), digits: d };
  });
}

const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;
const fold = (col: Prisma.Sql) => Prisma.sql`translate(${col}, ${RO_FROM}, ${RO_TO})`;
/** A search matching more orders than this is too broad to read; the newest ones are kept. */
const MAX_MATCHES = 20_000;

/** Ids of the orders matching every word, newest first. */
async function searchIds(words: SearchWord[], clientId?: string): Promise<string[]> {
  const conds = words.map((w) => {
    const text = like(w.text);
    const phone = w.digits
      ? Prisma.sql` OR regexp_replace(s."recipientPhone", '[^0-9]', '', 'g') LIKE ${like(w.digits)}
          OR regexp_replace(coalesce(s."backupPhone", ''), '[^0-9]', '', 'g') LIKE ${like(w.digits)}`
      : Prisma.empty;
    return Prisma.sql`(${fold(Prisma.sql`s."recipientName"`)} ILIKE ${text}
      OR ${fold(Prisma.sql`s."recipientAddress"`)} ILIKE ${text}
      OR ${fold(Prisma.sql`coalesce(s."recipientLocality", '')`)} ILIKE ${text}
      OR ${fold(Prisma.sql`c."name"`)} ILIKE ${text}
      OR coalesce(s."externalNumber", '') ILIKE ${text}
      OR replace(s."trackingNo", '-', '') ILIKE ${like(w.compact)}${phone})`;
  });
  const scope = clientId ? Prisma.sql` AND s."clientId" = ${clientId}` : Prisma.empty;
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT s.id FROM "Shipment" s JOIN "Client" c ON c.id = s."clientId"
    WHERE ${Prisma.join(conds, " AND ")}${scope}
    ORDER BY s."createdAt" DESC LIMIT ${MAX_MATCHES}`;
  return rows.map((r) => r.id);
}

/** The filters of the shipments list (also the CSV export and the portal) as a query. */
export async function shipmentWhere(f: ShipmentFilters): Promise<Prisma.ShipmentWhereInput> {
  const w: Prisma.ShipmentWhereInput = statusWhere(f.status);
  const words = searchWords(f.q ?? "");
  if (words.length) w.id = { in: await searchIds(words, f.client) };
  if (f.client) w.clientId = f.client;
  if (f.courier === "none") w.courierId = null;
  else if (f.courier) w.courierId = f.courier;
  if (isDay(f.from) || isDay(f.to)) {
    w.createdAt = {};
    if (isDay(f.from)) w.createdAt.gte = dayBounds(f.from).start;
    if (isDay(f.to)) w.createdAt.lt = dayBounds(f.to).end;
  }
  return w;
}
