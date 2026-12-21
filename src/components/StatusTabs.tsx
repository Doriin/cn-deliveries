"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { cx } from "@/components/ui";

/** The tabs over an order list. On a phone they scroll sideways, and the chosen one is brought into view. */
export function StatusTabs({ label, tabs, className }: { label: string; tabs: { key: string; href: string; label: string; count: number; on: boolean; alert: boolean }[]; className?: string }) {
  const nav = useRef<HTMLElement>(null);
  const current = tabs.find((x) => x.on)?.key;
  useEffect(() => {
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);
  return (
    <nav ref={nav} className={cx("ui-tabs no-print", className ?? "mb-4")} aria-label={label}>
      {tabs.map((x) => (
        <Link key={x.key} href={x.href} aria-current={x.on ? "page" : undefined} className="ui-tab">
          {x.label}
          <i data-tone={x.alert && x.count > 0 ? "bad" : undefined}>{x.count}</i>
        </Link>
      ))}
    </nav>
  );
}
