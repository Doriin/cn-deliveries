"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays, X } from "lucide-react";
import { todayMD } from "@/lib/dates";
import { dayText, parseDayText } from "@/lib/dateText";
import { Calendar } from "./Calendar";
import { typeInto, usePopover } from "./usePopover";
import { cx } from "./ui";

/**
 * A date: typed ("24.12") or picked from a calendar in the app's language, starting on Monday. The form gets YYYY-MM-DD
 * under `name`, as from the browser's own date field, which writes dates in the browser's language instead.
 */
export function DateInput({ name, value: given, defaultValue = "", onChange, min, max, required, className, title, placeholder, quick, "aria-label": label }: {
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (day: string) => void;
  /** Earliest and latest day allowed (YYYY-MM-DD). */
  min?: string;
  max?: string;
  required?: boolean;
  className?: string;
  title?: string;
  placeholder?: string;
  /** False where the page already has its own "today" and "tomorrow" buttons. */
  quick?: boolean;
  "aria-label"?: string;
}) {
  const t = useTranslations("dateField");
  const [own, setOwn] = useState(defaultValue);
  const value = given ?? own;
  const [text, setText] = useState(dayText(value));
  const [keyboard, setKeyboard] = useState(false);
  const { anchor, panel, open, setOpen } = usePopover<HTMLDivElement, HTMLDivElement>();
  const field = useRef<HTMLInputElement>(null);
  const sent = useRef<HTMLInputElement>(null);
  const today = todayMD();

  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);

  // The value can also change from outside (a "Tomorrow" button, cleared filters).
  useEffect(() => {
    if (document.activeElement !== field.current || parseDayText(field.current?.value ?? "", todayMD()) !== (value || null)) setText(dayText(value));
  }, [value]);

  useEffect(() => {
    // On a phone a tap opens the calendar, not the keyboard over it.
    if (field.current && matchMedia("(pointer: coarse)").matches) field.current.inputMode = "none";
  }, []);

  const typed = parseDayText(text, today);
  const problem = !text.trim() ? "" : !typed ? t("bad") : min && typed < min ? t("tooEarly", { date: dayText(min) }) : max && typed > max ? t("tooLate", { date: dayText(max) }) : "";
  useEffect(() => field.current?.setCustomValidity(problem), [problem]);

  const commit = (day: string) => typeInto(sent.current, day);
  const show = (keys = false) => {
    if (field.current?.matches(":disabled")) return;
    setKeyboard(keys);
    setOpen(true);
  };
  const pick = (day: string) => {
    commit(day);
    setText(dayText(day));
    setOpen(false);
    field.current?.focus();
  };

  return (
    <div ref={anchor} className={cx("dp", className ?? "w-full")}>
      <input
        ref={field}
        className="ui-field dp-text"
        data-draft
        value={text}
        required={required}
        title={title}
        aria-label={label}
        placeholder={placeholder ?? t("placeholder")}
        autoComplete="off"
        inputMode="numeric"
        maxLength={12}
        onChange={(e) => {
          setText(e.target.value);
          const day = parseDayText(e.target.value, today);
          // A year half typed ("24.12.20") is a real date too, but not the one meant.
          const whole = !/\d{4}$/.test(e.target.value) ? /[\s./-]\d{1,2}[\s./-]\d{1,2}$/.test(e.target.value) : false;
          if (!e.target.value.trim()) commit("");
          else if (day && allowed(day) && !whole) commit(day);
        }}
        onBlur={(e) => {
          if (panel.current?.contains(e.relatedTarget)) return;
          if (typed && allowed(typed)) {
            commit(typed);
            setText(dayText(typed));
          }
        }}
        onClick={() => !open && show()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (open) panel.current?.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus();
            else show(true);
          } else if (e.key === "Enter" && typed && allowed(typed)) commit(typed);
          else if (e.key === "Tab") setOpen(false);
        }}
      />
      {/* What the form sends. */}
      <input ref={sent} className="sr-only" data-now name={name} value={value} tabIndex={-1} aria-hidden readOnly={false} onChange={(e) => { setOwn(e.target.value); onChange?.(e.target.value); }} />
      {!required && value ? (
        <button type="button" className="dp-btn" aria-label={t("clear")} title={t("clear")} onClick={() => { commit(""); setText(""); setOpen(false); }}><X aria-hidden /></button>
      ) : (
        <button type="button" className="dp-btn" aria-label={t("open")} tabIndex={-1} onClick={() => (open ? setOpen(false) : show())}><CalendarDays aria-hidden /></button>
      )}
      {open && <Calendar panel={panel} value={value} min={min} max={max} keyboard={keyboard} quick={quick} onPick={pick} />}
    </div>
  );
}
