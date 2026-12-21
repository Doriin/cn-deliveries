"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Search } from "lucide-react";
import type { Found } from "@/app/api/search/route";
import { StatusBadge } from "./StatusBadge";
import { usePopover } from "./usePopover";

/** The typed text, marked where it stands in a name or a number. */
function Hit({ text, q }: { text: string; q: string }): ReactNode {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  return at < 0 ? text : <>{text.slice(0, at)}<mark>{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}

/**
 * Search box in the office menu: orders and clients appear while typing. "/" or Ctrl/⌘+K jumps to it from anywhere. Enter
 * opens the marked row; with none marked it searches as before, so a USB scanner can type straight into it.
 */
export function HeaderSearch({ placeholder }: { placeholder: string }) {
  const t = useTranslations("find");
  const router = useRouter();
  const path = usePathname();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; data: Found } | null>(null);
  const [at, setAt] = useState(-1);
  const { anchor, panel, open, setOpen, place } = usePopover<HTMLFormElement, HTMLDivElement>({ matchWidth: true });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        field.current?.focus();
        field.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Another page: the search is done.
  useEffect(() => { setOpen(false); setQ(""); setFound(null); }, [path, setOpen]);

  const text = q.trim();
  useEffect(() => {
    setAt(-1);
    if (text.length < 2) return setFound(null);
    const stop = new AbortController();
    const wait = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(text)}`, { signal: stop.signal });
        if (r.ok && r.headers.get("content-type")?.includes("json")) setFound({ q: text, data: await r.json() });
      } catch {
        // Typed on, or offline: Enter still searches the list.
      }
    }, 160);
    return () => { stop.abort(); window.clearTimeout(wait); };
  }, [text]);

  const visible = open && !!found && text.length >= 2;
  useEffect(() => { if (visible) place(); }, [visible, found, place]);
  useEffect(() => { if (visible) panel.current?.querySelector('[data-at="true"]')?.scrollIntoView({ block: "nearest" }); }, [visible, at, panel]);

  const all = `/find?q=${encodeURIComponent(text)}`;
  const data = found?.data;
  const targets = data ? [...data.orders.map((o) => `/shipments/${o.id}`), ...data.clients.map((c) => `/clients/${c.id}`), ...(data.total > data.orders.length ? [all] : [])] : [];
  const go = (href: string) => { setOpen(false); field.current?.blur(); router.push(href); };
  /** Mouse and keyboard mark the same row. */
  const row = (i: number) => ({ id: `${id}${i}`, role: "option", "aria-selected": i === at, "data-at": i === at, onPointerMove: () => i !== at && setAt(i), onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onClick: () => go(targets[i]!) });

  return (
    <form ref={anchor} action="/find" role="search" className="sh-search" onSubmit={(e) => { e.preventDefault(); if (text) go(all); }}>
      <Search aria-hidden />
      <input
        ref={field} name="q" type="search" enterKeyHint="search" autoComplete="off" placeholder={placeholder} aria-label={placeholder}
        role="combobox" aria-expanded={visible} aria-controls={`${id}list`} aria-autocomplete="list" aria-activedescendant={visible && at >= 0 ? `${id}${at}` : undefined}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!visible || !targets.length) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setAt((i) => (e.key === "ArrowDown" ? (i + 1) % targets.length : (i <= 0 ? targets.length : i) - 1));
          } else if (e.key === "Enter" && at >= 0) {
            e.preventDefault();
            go(targets[at]!);
          }
        }}
      />
      <kbd>/</kbd>
      {visible && data && (
        <div ref={panel} id={`${id}list`} popover="manual" role="listbox" aria-label={placeholder} className="ui-pop fs-pop">
          {data.orders.length > 0 && <div className="fs-group" role="presentation">{t("orders", { count: data.total })}</div>}
          {data.orders.map((o, i) => (
            <div key={o.id} className="fs-row" {...row(i)}>
              <b><Hit text={o.who || o.trackingNo} q={text} /></b>
              <span className="end"><StatusBadge status={o.status} /></span>
              <small><Hit text={[o.client.toLowerCase().includes(text.toLowerCase()) && o.client, o.phone, o.place].filter(Boolean).join(" · ")} q={text} /></small>
              <small className="end">{o.trackingNo}</small>
            </div>
          ))}
          {data.clients.length > 0 && <div className="fs-group" role="presentation">{t("clients")}</div>}
          {data.clients.map((c, k) => <div key={c.id} className="fs-row" {...row(data.orders.length + k)}><b><Hit text={c.name} q={text} /></b></div>)}
          {data.total > data.orders.length && <div className="fs-all" {...row(targets.length - 1)}>{t("all", { count: data.total })}<ArrowRight aria-hidden /></div>}
          {targets.length === 0 && <div className="fs-none">{t("none", { text: found.q })}</div>}
        </div>
      )}
    </form>
  );
}
