import { addDays, calendarDate, isDay } from "./dates";

/** Dates as people type and read them here: "21.12.2026". Pure, so the calendar field works the same on every device. */

/** YYYY-MM-DD → "21.12.2026"; anything else → "". */
export function dayText(day: string | null | undefined): string {
  if (!isDay(day)) return "";
  const [y, m, d] = day.split("-");
  return `${d}.${m}.${y}`;
}

/**
 * "21.12.2026", "21/12/26", "21 12", "2112" → YYYY-MM-DD, or null when it is not a real date. Without a year it is the one
 * closest to `today`, so "3.1" typed in December means next January and "28.12" typed in January means last December.
 */
export function parseDayText(text: string, today: string): string | null {
  const raw: string = text.trim();
  if (/^\d{4}-/.test(raw)) return isDay(raw) ? raw : null;
  const parts = /^\d{4}$|^\d{6}$|^\d{8}$/.test(raw) ? [raw.slice(0, 2), raw.slice(2, 4), raw.slice(4)].filter(Boolean) : raw.split(/[\s./-]+/).filter(Boolean);
  if (parts.length < 2 || parts.length > 3 || !parts.every((p) => /^\d+$/.test(p))) return null;
  const [d, m, y] = parts as [string, string, string | undefined];
  if (d.length > 2 || m.length > 2 || (y && y.length !== 2 && y.length !== 4)) return null;
  const make = (year: number) => {
    const day = `${String(year).padStart(4, "0")}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    return isDay(day) ? day : null;
  };
  if (y) return make(y.length === 2 ? 2000 + Number(y) : Number(y));
  const year = Number(today.slice(0, 4));
  const far = (day: string) => Math.abs(calendarDate(day).getTime() - calendarDate(today).getTime());
  return [year - 1, year, year + 1].map(make).filter((x) => x !== null).sort((a, b) => far(a) - far(b))[0] ?? null;
}

/** The weeks (Monday first) that show a month (YYYY-MM), with the days of the months around it. */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const start = addDays(first, -((calendarDate(first).getUTCDay() + 6) % 7));
  const weeks: string[][] = [];
  for (let day = start; day.slice(0, 7) <= month; day = addDays(day, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  return weeks;
}

/** The same day in another month, or that month's last day: 31.01 → 28.02. */
export function sameDayIn(day: string, month: string): string {
  const want = `${month}-${day.slice(8)}`;
  if (isDay(want)) return want;
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));
  return last.toISOString().slice(0, 10);
}
