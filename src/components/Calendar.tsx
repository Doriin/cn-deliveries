"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, calendarDate, fmtMonth, shiftMonth, todayMD } from "@/lib/dates";
import { monthWeeks, sameDayIn } from "@/lib/dateText";

const intl = (l: string) => (l === "en" ? "en-GB" : l === "ru" ? "ru-RU" : "ro-MD");

/** The month panel of a date field: Monday first, arrow keys between days, a press on the title to jump months. */
export function Calendar({ panel, value, min, max, keyboard, quick = true, onPick }: {
  panel: RefObject<HTMLDivElement | null>;
  /** YYYY-MM-DD, or "" when nothing is chosen yet. */
  value: string;
  min?: string;
  max?: string;
  /** Opened from the keyboard: the focus goes to the day. */
  keyboard?: boolean;
  /** Buttons for today and the day next to it. */
  quick?: boolean;
  onPick: (day: string) => void;
}) {
  const t = useTranslations("dateField");
  const locale = useLocale();
  const today = todayMD();
  const [cursor, setCursor] = useState(value || (min && today < min ? min : max && today > max ? max : today));
  const [months, setMonths] = useState(false);
  /** After a key press the focus follows the day. */
  const follow = useRef(!!keyboard);
  const month = cursor.slice(0, 7);
  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);

  useEffect(() => { if (value) setCursor(value); }, [value]);
  useLayoutEffect(() => {
    if (follow.current) panel.current?.querySelector<HTMLElement>(`[data-day="${cursor}"], [data-month="${month}"]`)?.focus();
  }, [cursor, month, months, panel]);

  const onGridKey = (e: KeyboardEvent) => {
    const step = months
      ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: -12, PageDown: 12 }[e.key]
      : { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const jump = !months && { PageUp: -1, PageDown: 1 }[e.key];
    if (!step && !jump) return;
    e.preventDefault();
    follow.current = true;
    setCursor((c) => (months || jump ? sameDayIn(c, shiftMonth(c.slice(0, 7), (step || jump) as number)) : addDays(c, step!)));
  };
  const shift = (n: number) => {
    follow.current = false;
    setCursor((c) => sameDayIn(c, shiftMonth(c.slice(0, 7), n)));
  };
  const near = (max && max <= today ? ([["yesterday", -1], ["today", 0]] as const) : ([["today", 0], ["tomorrow", 1]] as const)).filter(([, n]) => allowed(addDays(today, n)));
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const name = (day: string, o: Intl.DateTimeFormatOptions) => calendarDate(day).toLocaleDateString(intl(locale), { timeZone: "UTC", ...o });
  const weeks = monthWeeks(month);

  return (
    <div ref={panel} popover="manual" className="ui-pop dp-pop" role="dialog" aria-label={t("open")} onClick={(e) => e.preventDefault()}>
      <div className="dp-head">
        <button type="button" className="dp-nav" aria-label={t(months ? "prevYear" : "prevMonth")} onClick={() => shift(months ? -12 : -1)}><ChevronLeft aria-hidden /></button>
        <button type="button" className="dp-title" aria-live="polite" aria-expanded={months} onClick={() => { follow.current = false; setMonths((m) => !m); }}>{months ? month.slice(0, 4) : cap(fmtMonth(month, locale))}</button>
        <button type="button" className="dp-nav" aria-label={t(months ? "nextYear" : "nextMonth")} onClick={() => shift(months ? 12 : 1)}><ChevronRight aria-hidden /></button>
      </div>
      {months ? (
        <div className="dp-months" onKeyDown={onGridKey}>
          {Array.from({ length: 12 }, (_, i) => `${month.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`).map((m) => (
            <button key={m} type="button" data-month={m} tabIndex={m === month ? 0 : -1} aria-pressed={m === value.slice(0, 7)} data-today={m === today.slice(0, 7) || undefined}
              onClick={() => { follow.current = false; setCursor((c) => sameDayIn(c, m)); setMonths(false); }}>
              {name(`${m}-01`, { month: "short" }).replace(".", "")}
            </button>
          ))}
        </div>
      ) : (
        <table className="dp-grid" role="grid" onKeyDown={onGridKey}>
          <thead>
            <tr>{weeks[0]!.map((d) => <th key={d} scope="col" abbr={name(d, { weekday: "long" })}>{name(d, { weekday: "short" }).replace(".", "")}</th>)}</tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]}>
                {week.map((d, i) => (
                  <td key={d} role="gridcell" aria-selected={d === value}>
                    <button type="button" data-day={d} tabIndex={d === cursor ? 0 : -1} disabled={!allowed(d)} aria-current={d === today ? "date" : undefined}
                      data-other={d.slice(0, 7) !== month || undefined} data-weekend={i > 4 || undefined} data-on={d === value || undefined}
                      aria-label={name(d, { dateStyle: "full" })} onClick={() => allowed(d) && onPick(d)}>
                      {Number(d.slice(8))}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {quick && near.length > 0 && <div className="dp-foot">{near.map(([k, n]) => <button key={k} type="button" data-on={value === addDays(today, n) || undefined} onClick={() => onPick(addDays(today, n))}>{t(k)}</button>)}</div>}
    </div>
  );
}
