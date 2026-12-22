"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { TriangleAlert, X } from "lucide-react";
import { normalizeLocality } from "@/lib/text";

const split = (v: string) => v.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
const same = (a: string, b: string) => normalizeLocality(a) === normalizeLocality(b);

/** A locality of another zone. */
export type Elsewhere = { key: string; name: string; zone: string; price: string };

/**
 * Localities as removable chips. Saved through the same `localities` field the action already reads (one per line). One that
 * belongs to another zone takes its price from here once saved, so its move is ticked first (`move`, their keys).
 */
export function LocalityChips({ initial, elsewhere, placeholder, removeLabel }: { initial: string[]; elsewhere: Elsewhere[]; placeholder: string; removeLabel: string }) {
  const t = useTranslations("zones");
  const [items, setItems] = useState(initial);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const add = (raw: string) => {
    const fresh = split(raw);
    if (fresh.length === 0) return;
    setItems((cur) => {
      const next = [...cur];
      for (const n of fresh) if (!next.some((x) => same(x, n))) next.push(elsewhere.find((e) => same(e.name, n))?.name ?? n);
      return next.sort((a, b) => a.localeCompare(b));
    });
    setDraft("");
  };

  const moving = elsewhere.filter((e) => items.some((n) => normalizeLocality(n) === e.key));

  return (
    <>
      <div
        className="flex min-h-10 flex-wrap gap-1.5 rounded-[10px] border border-slate-300 bg-white p-1.5 shadow-[0_1px_2px_rgb(12_26_43/0.04)] transition-[border-color,box-shadow] duration-150 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15"
        onClick={(e) => {
          if (e.target === e.currentTarget) input.current?.focus();
        }}
      >
        <input type="hidden" name="localities" value={[...items, ...split(draft)].join("\n")} />
        {items.map((name) => (
          <span key={name} className="inline-flex h-7 items-center gap-0.5 rounded-full bg-slate-100 pl-2.5 pr-1 text-[13px] font-medium text-slate-700">
            {name}
            <button
              type="button"
              aria-label={removeLabel.replace("{name}", name)}
              onClick={() => setItems((cur) => cur.filter((x) => x !== name))}
              className="grid h-5 w-5 place-items-center rounded-full text-slate-400 transition-colors duration-150 hover:bg-slate-300 hover:text-slate-800"
            >
              <X className="h-3 w-3" aria-hidden />
            </button>
          </span>
        ))}
        <input
          ref={input}
          value={draft}
          onChange={(e) => (/[\n,;]/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // Enter adds the locality instead of saving the whole zone.
              e.preventDefault();
              add(draft);
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/[\n,;]/.test(text)) {
              e.preventDefault();
              add(text);
            }
          }}
          onBlur={() => add(draft)}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
          enterKeyHint="done"
          className="h-7 min-w-56 flex-1 bg-transparent px-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
      </div>
      {moving.length > 0 && (
        <div className="ui-alert ui-alert-info mt-2" role="status">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div className="grid min-w-0 gap-2">
            <ul>{moving.map((m) => <li key={m.key}>{t("elsewhere", { name: m.name, zone: m.zone, price: m.price })}</li>)}</ul>
            <label className="flex items-start gap-2.5 font-normal">
              {/* Another list is another decision: the tick starts again. */}
              <input key={moving.map((m) => m.key).join()} type="checkbox" name="move" required value={moving.map((m) => m.key).join("\n")} className="mt-0.5" />
              <span>{t("moveHere")}</span>
            </label>
          </div>
        </div>
      )}
    </>
  );
}
