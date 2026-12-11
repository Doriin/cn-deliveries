import type { DocumentKind, LeaveKind, SalaryEntryKind } from "@prisma/client";
import { addDays, calendarDate, shiftMonth, todayMD } from "./dates";

/** Rules for the company's people and vehicles: what expires, leave days, salaries and fuel. */

export const EMPLOYEE_DOCUMENTS: DocumentKind[] = ["CONTRACT", "ID_CARD", "LICENSE", "MEDICAL", "OTHER"];
export const VEHICLE_DOCUMENTS: DocumentKind[] = ["REGISTRATION", "INSURANCE", "INSPECTION", "OTHER"];
export const LEAVE_KINDS: LeaveKind[] = ["ANNUAL", "SICK", "UNPAID", "OTHER"];
export const SALARY_KINDS: SalaryEntryKind[] = ["ADVANCE", "SALARY", "BONUS", "DEDUCTION"];

/** What one document may weigh, all its pages together. */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const MAX_DOCUMENT_FILES = 10;

/** How long before a date runs out the office is warned. */
export const WARN_DAYS = 30;

const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const monthOf = (d: Date) => d.toISOString().slice(0, 7);

/* ---------- dates that run out ---------- */

export type Expiry = "none" | "ok" | "soon" | "expired";

/** The date itself is still a valid day. */
export function expiry(date: Date | null | undefined, today = todayMD()): Expiry {
  if (!date) return "none";
  const day = dayOf(date);
  return day < today ? "expired" : day <= addDays(today, WARN_DAYS) ? "soon" : "ok";
}

type Doc = { kind: DocumentKind; title: string | null; expiresAt: Date | null; createdAt: Date };

/** The documents in force: the latest of each kind. One that was replaced by a newer one no longer needs attention. */
export function currentDocuments<T extends Doc>(docs: T[]): T[] {
  const latest = new Map<string, T>();
  for (const doc of docs) {
    const key = doc.kind === "OTHER" ? `OTHER:${(doc.title ?? "").trim().toLowerCase()}` : doc.kind;
    const seen = latest.get(key);
    if (!seen || doc.createdAt > seen.createdAt) latest.set(key, doc);
  }
  return [...latest.values()];
}

/* ---------- leave ---------- */

/** Calendar days from the first to the last day off, both counted. */
export function countLeaveDays(start: string, end: string): number {
  return Math.max(0, Math.round((calendarDate(end).getTime() - calendarDate(start).getTime()) / 864e5) + 1);
}

type LeavePeriod = { kind: LeaveKind; startDate: Date; endDate: Date; days: number };

export function overlaps(taken: Pick<LeavePeriod, "startDate" | "endDate">[], start: Date, end: Date): boolean {
  return taken.some((l) => l.startDate <= end && l.endDate >= start);
}

/** Annual leave used and left this year (a leave belongs to the year it starts in), who is away today, and the next leave. */
export function leaveStatus<T extends LeavePeriod>(leaves: T[], allowance: number, today = todayMD()) {
  const year = today.slice(0, 4);
  const now = calendarDate(today);
  const used = leaves.filter((l) => l.kind === "ANNUAL" && dayOf(l.startDate).startsWith(year)).reduce((a, l) => a + l.days, 0);
  const ahead = leaves.filter((l) => l.startDate > now).sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  return { used, left: allowance - used, now: leaves.find((l) => l.startDate <= now && l.endDate >= now) ?? null, next: ahead[0] ?? null };
}

/* ---------- salaries ---------- */

type Rate = { fromMonth: Date; amount: number };
type Entry = { month: Date; kind: SalaryEntryKind; amount: number };

export type SalaryMonth<E extends Entry = Entry> = {
  /** YYYY-MM */
  month: string;
  /** bani: the salary agreed for this month */
  salary: number;
  /** bani: advances and salary given */
  paid: number;
  deducted: number;
  /** bani: on top of the salary, so it does not lower what is left */
  bonus: number;
  /** bani: negative when more was given than agreed */
  left: number;
  entries: E[];
};

/** The salary agreed for a month: the latest one that starts in it or before it. */
export function salaryFor(rates: Rate[], month: string): number {
  return rates.filter((r) => monthOf(r.fromMonth) <= month).sort((a, b) => b.fromMonth.getTime() - a.fromMonth.getTime())[0]?.amount ?? 0;
}

/** Every month from the first salary or payment up to `thisMonth`, newest first. No salary is owed after the month they left. */
export function salaryMonths<E extends Entry>(rates: Rate[], entries: E[], thisMonth: string, leftMonth?: string | null): SalaryMonth<E>[] {
  const paidMonths = entries.map((e) => monthOf(e.month));
  const started = rates.map((r) => monthOf(r.fromMonth)).filter((m) => m <= thisMonth);
  const first = [...started, ...paidMonths].sort()[0];
  if (!first) return [];
  const owedUntil = leftMonth && leftMonth < thisMonth ? leftMonth : thisMonth;
  const last = [owedUntil, ...paidMonths].sort().at(-1)!;
  const out: SalaryMonth<E>[] = [];
  for (let month = last; month >= first; month = shiftMonth(month, -1)) {
    const own = entries.filter((e) => monthOf(e.month) === month);
    const sum = (...kinds: SalaryEntryKind[]) => own.filter((e) => kinds.includes(e.kind)).reduce((a, e) => a + e.amount, 0);
    const salary = leftMonth && month > leftMonth ? 0 : salaryFor(rates, month);
    const paid = sum("ADVANCE", "SALARY");
    const deducted = sum("DEDUCTION");
    out.push({ month, salary, paid, deducted, bonus: sum("BONUS"), left: salary - paid - deducted, entries: own });
  }
  return out;
}

/* ---------- vehicles and fuel ---------- */

/** Moldovan plates in one format: "ABC 123". */
export function normalizePlate(input: string): string {
  const s = input.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return s.includes(" ") ? s : s.replace(/^(\p{L}+)(\p{N}+)$/u, "$1 $2");
}

/** Liters as printed on the receipt ("35,47", "35.470 l") into milliliters. Null when missing, zero or not a number. */
export function parseLiters(input: string | null | undefined): number | null {
  const s = (input ?? "").replace(/\s/g, "").replace(/(l|л)$/i, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 1000) || null;
}

export function formatLiters(milliliters: number, locale?: string): string {
  const lang = locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "ro-MD";
  return `${(milliliters / 1000).toLocaleString(lang, { maximumFractionDigits: 2 })} ${locale === "ru" ? "л" : "l"}`;
}

type RefuelRow = { filledAt: Date; milliliters: number; amount: number };

/** Refuels by calendar month in Moldova time, newest first, with each month's totals. */
export function refuelMonths<T extends RefuelRow>(rows: T[]): { month: string; rows: T[]; milliliters: number; amount: number }[] {
  const months = new Map<string, { month: string; rows: T[]; milliliters: number; amount: number }>();
  for (const r of [...rows].sort((a, b) => b.filledAt.getTime() - a.filledAt.getTime())) {
    const month = todayMD(r.filledAt).slice(0, 7);
    const m = months.get(month) ?? { month, rows: [], milliliters: 0, amount: 0 };
    m.rows.push(r);
    m.milliliters += r.milliliters;
    m.amount += r.amount;
    months.set(month, m);
  }
  return [...months.values()];
}
