const TZ = "Europe/Chisinau";
const DAY_MS = 86_400_000;
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

function tzOffsetMs(date: Date): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(date.getTime() / 1000) * 1000;
}

/** Today as YYYY-MM-DD in Moldova time. */
export function todayMD(now = new Date()): string {
  const parts = dayFormat.formatToParts(now);
  const get = (type: "year" | "month" | "day") => parts.find((part) => part.type === type)!.value;
  return `${get("year").padStart(4, "0")}-${get("month")}-${get("day")}`;
}

/** UTC midnight representation of a calendar date stored in a database DATE column. */
export function calendarDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

export function addDays(day: string, count: number): string {
  return new Date(calendarDate(day).getTime() + count * DAY_MS).toISOString().slice(0, 10);
}

/** Whether a delivery day is over on `today` (YYYY-MM-DD). The day the order already had (`before`) can stay. */
export function dayPassed(day: Date | null | undefined, today: string, before?: Date | null): boolean {
  if (!day || day.getTime() === before?.getTime()) return false;
  return day.toISOString().slice(0, 10) < today;
}

/** [start, end) of a Moldova calendar day (YYYY-MM-DD) as UTC instants. */
export function dayBounds(day: string): { start: Date; end: Date } {
  const guess = calendarDate(day);
  const start = new Date(guess.getTime() - tzOffsetMs(guess));
  const next = new Date(guess.getTime() + DAY_MS);
  const end = new Date(next.getTime() - tzOffsetMs(next));
  return { start, end };
}

export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith("0000")) return false;
  const date = calendarDate(v);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v;
}

export function isMonth(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}$/.test(v) && isDay(`${v}-01`);
}

export function shiftMonth(month: string, count: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + count, 1)).toISOString().slice(0, 7);
}

/** [start, end) of a Moldova calendar month (YYYY-MM) as UTC instants. */
export function monthBounds(month: string): { start: Date; end: Date } {
  return { start: dayBounds(`${month}-01`).start, end: dayBounds(`${shiftMonth(month, 1)}-01`).start };
}

const intlLocale = (l?: string) => (l === "en" ? "en-GB" : l === "ru" ? "ru-RU" : "ro-MD");

/** Date in Moldova time, e.g. 17.11.2026 */
export function fmtDate(d: Date, locale?: string): string {
  return d.toLocaleDateString(intlLocale(locale), { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Date + time in Moldova time, e.g. 17.11.2026, 02:23 */
export function fmtDateTime(d: Date, locale?: string): string {
  return d.toLocaleString(intlLocale(locale), { timeZone: TZ, dateStyle: "short", timeStyle: "short" });
}

/** Weekday and day in Moldova time, e.g. "marți, 17 noiembrie". */
export function fmtDayLong(d: Date, locale?: string): string {
  return d.toLocaleDateString(intlLocale(locale), { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
}

/** A stored calendar date (UTC midnight), e.g. "17 nov." */
export function fmtDayShort(d: Date, locale?: string): string {
  return d.toLocaleDateString(intlLocale(locale), { timeZone: "UTC", day: "numeric", month: "short" });
}

/** A stored calendar date (UTC midnight), e.g. "17 noiembrie" */
export function fmtDayMonth(d: Date, locale?: string): string {
  return d.toLocaleDateString(intlLocale(locale), { timeZone: "UTC", day: "numeric", month: "long" });
}

/** A calendar month (YYYY-MM), e.g. "decembrie 2026". */
export function fmtMonth(month: string, locale?: string): string {
  return calendarDate(`${month}-01`).toLocaleDateString(intlLocale(locale), { timeZone: "UTC", month: "long", year: "numeric" });
}
