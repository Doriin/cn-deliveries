"use client";

import { useRef } from "react";
import { CalendarClock } from "lucide-react";
import { ActionForm, type FormState } from "./ActionForm";
import { Calendar } from "./Calendar";
import { SubmitButton } from "./SubmitButton";
import { usePopover } from "./usePopover";

/** A button that opens a calendar and saves as soon as a day is picked. `fields` go along with the day, sent as `name`. */
export function DayButton({ action, name, fields, min, value = "", label }: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  name: string;
  fields: Record<string, string>;
  /** Earliest day, YYYY-MM-DD. */
  min: string;
  value?: string;
  label: string;
}) {
  const { anchor, panel, open, setOpen } = usePopover<HTMLSpanElement, HTMLDivElement>();
  const day = useRef<HTMLInputElement>(null);
  return (
    <ActionForm action={action} className="contents">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input ref={day} type="hidden" name={name} />
      <span ref={anchor} className="inline-flex">
        <SubmitButton variant="secondary" size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open); }}>
          <CalendarClock size={14} aria-hidden />{label}
        </SubmitButton>
      </span>
      {open && (
        <Calendar
          panel={panel}
          value={value}
          min={min}
          onPick={(d) => {
            day.current!.value = d;
            setOpen(false);
            day.current!.form!.requestSubmit();
          }}
        />
      )}
    </ActionForm>
  );
}
