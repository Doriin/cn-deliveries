"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { cx } from "@/components/ui";

/** The order list's tabs. On a phone they scroll sideways, and the chosen one is brought into view. */
export function StatusTabs({ label, tabs }: { label: string; tabs: { key: string; href: string; label: string; count: number; on: boolean; alert: boolean }[] }) {
  const nav = useRef<HTMLElement>(null);
  const current = tabs.find((x) => x.on)?.key;
  useEffect(() => {
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  return (
    <nav ref={nav} className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1" aria-label={label}>
      {tabs.map((x) => (
        <Link
          key={x.key}
          href={x.href}
          aria-current={x.on ? "page" : undefined}
          className={cx(
            "flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm transition-[background-color,color,box-shadow] duration-150",
            x.on ? "bg-ink-950 font-semibold text-white shadow-sm" : "font-medium text-slate-600 hover:bg-slate-900/5 hover:text-slate-900",
          )}
        >
          {x.label}
          <span className={cx("rounded-full px-1.5 text-xs font-bold tabular-nums", x.alert ? "bg-red-500 text-white" : x.on ? "bg-white/15 text-white" : "bg-slate-900/5 text-slate-500")}>{x.count}</span>
        </Link>
      ))}
    </nav>
  );
}
