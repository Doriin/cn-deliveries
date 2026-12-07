import { calendarDate, isDay } from "./dates";

export function str(form: FormData, name: string): string | null {
  const v = form.get(name);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

export function bool(form: FormData, name: string): boolean {
  const v = form.get(name);
  return v === "on" || v === "true" || v === "1";
}

export function date(form: FormData, name: string): Date | null {
  const v = str(form, name);
  return isDay(v) ? calendarDate(v) : null;
}

export function int(form: FormData, name: string, fallback = 0): number {
  const v = str(form, name);
  const n = v === null ? NaN : parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

/** Date → "YYYY-MM-DD" for <input type="date">. */
export function dateInput(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : "";
}
