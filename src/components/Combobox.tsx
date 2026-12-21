"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown } from "lucide-react";
import { foldText } from "@/lib/text";
import { typeInto, usePopover } from "./usePopover";
import { cx } from "./ui";

export type Option = { value: string; label: string; /** Small text on the right. */ hint?: string };

const SHOWN = 60;

/** The options with every typed word somewhere in them; the ones that start with the text come first. */
export function matchOptions(options: Option[], query: string): Option[] {
  const q = foldText(query);
  if (!q) return options;
  const words = q.split(" ");
  const rows = options.map((o) => ({ o, text: foldText(o.label) })).filter(({ text }) => words.every((w) => text.includes(w)));
  return [...rows.filter((r) => r.text.startsWith(q)), ...rows.filter((r) => !r.text.startsWith(q))].map((r) => r.o);
}

/**
 * A list you can type into. Picks one of `options` and sends its value under `name`; with `free` any text is allowed and the
 * options are only suggestions (localities), so the form gets the text itself.
 */
export function Combobox({ name, options, value: given, defaultValue = "", onChange, required, free, placeholder, autoFocus, className, "aria-label": label }: {
  name: string;
  options: Option[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  free?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const t = useTranslations("combo");
  const id = useId();
  const [own, setOwn] = useState(defaultValue);
  const value = given ?? own;
  const change = (v: string) => { setOwn(v); onChange?.(v); };
  const chosen = options.find((o) => o.value === value);
  const shownText = free ? value : (chosen?.label ?? "");
  /** What is being typed; null while nothing is. */
  const [draft, setDraft] = useState<string | null>(null);
  const [at, setAt] = useState(-1);
  const { anchor, panel, open, setOpen, place } = usePopover<HTMLDivElement, HTMLUListElement>({ matchWidth: true });
  const field = useRef<HTMLInputElement>(null);
  const sent = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => matchOptions(options, (free ? value : draft) ?? "").slice(0, SHOWN), [options, free, value, draft]);
  // Free text with nothing to suggest needs no panel.
  const visible = open && (rows.length > 0 || !free);

  useLayoutEffect(() => {
    if (visible) place();
  }, [visible, rows, place]);
  useEffect(() => {
    if (visible) panel.current?.querySelector('[data-at="true"]')?.scrollIntoView({ block: "nearest" });
  }, [visible, at, panel]);

  const show = () => {
    if (field.current?.matches(":disabled")) return;
    setAt(free ? -1 : Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const done = () => {
    setDraft(null);
    setOpen(false);
  };
  const pick = (o: Option) => {
    if (free) change(o.label);
    else typeInto(sent.current, o.value);
    done();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      if (rows.length) setAt((i) => (e.key === "ArrowDown" ? (i + 1) % rows.length : (i <= 0 ? rows.length : i) - 1));
    } else if (e.key === "Enter" && visible && rows[at]) {
      // Enter takes the marked row; the next one saves the form.
      e.preventDefault();
      pick(rows[at]);
    } else if (e.key === "Enter" && !free && draft !== null) {
      // Text that matches nothing must not save the form with the earlier choice.
      e.preventDefault();
    } else if (e.key === "Tab" && visible && !free && draft && rows[at]) pick(rows[at]);
  };

  return (
    <div ref={anchor} className={cx("cb", className ?? "w-full")}>
      <input
        ref={field}
        className="ui-field cb-text"
        data-draft={free ? undefined : true}
        name={free ? name : undefined}
        role="combobox"
        aria-expanded={visible}
        aria-controls={`${id}list`}
        aria-autocomplete="list"
        aria-activedescendant={visible && rows[at] ? `${id}${at}` : undefined}
        aria-label={label}
        value={draft ?? shownText}
        required={required}
        placeholder={placeholder ?? (free ? undefined : t("placeholder"))}
        autoComplete="off"
        autoFocus={autoFocus}
        onChange={(e) => {
          if (free) change(e.target.value);
          else setDraft(e.target.value);
          if (!free && !e.target.value && !required) typeInto(sent.current, "");
          setAt(free || !e.target.value ? -1 : 0);
          // A free field can also be filled in by a button elsewhere: nothing to suggest then.
          setOpen(!free || (e.target.value.trim().length > 0 && document.activeElement === e.target));
        }}
        onFocus={(e) => !free && e.currentTarget.select()}
        onClick={() => !open && !free && show()}
        onBlur={(e) => !panel.current?.contains(e.relatedTarget) && done()}
        onKeyDown={onKey}
      />
      {/* What the form sends. */}
      {!free && <input ref={sent} className="sr-only" data-now name={name} value={value} tabIndex={-1} aria-hidden onChange={(e) => change(e.target.value)} />}
      {!free && <ChevronsUpDown className="cb-ico" aria-hidden />}
      {visible && (
        <ul ref={panel} id={`${id}list`} popover="manual" role="listbox" className="ui-pop cb-list">
          {rows.map((o, i) => (
            <li
              key={o.value}
              id={`${id}${i}`}
              role="option"
              aria-selected={o.value === value}
              data-at={i === at}
              onPointerMove={() => i !== at && setAt(i)}
              // Before the field loses focus, which would close the list first.
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => { e.preventDefault(); pick(o); }}
            >
              <span>{o.label}</span>
              {o.hint && <small>{o.hint}</small>}
              {!free && o.value === value && <Check aria-hidden />}
            </li>
          ))}
          {rows.length === 0 && <li className="cb-none" role="presentation">{t("none", { text: draft ?? "" })}</li>}
        </ul>
      )}
    </div>
  );
}
