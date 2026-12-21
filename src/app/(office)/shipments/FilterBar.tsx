"use client";

import { useRef, useState, type ReactNode } from "react";
import Form from "next/form";
import { SlidersHorizontal } from "lucide-react";
import { btnClass, cx } from "@/components/ui";

/**
 * Filters apply as soon as something changes: selects and dates at once, typing after a short pause. On a phone the ones in
 * `more` stay behind a button that tells how many are set.
 */
export function FilterBar({ action, children, more, className }: { action: string; children: ReactNode; more?: { label: string; count: number; fields: ReactNode }; className?: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const submit = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => ref.current?.requestSubmit(), delay);
  };
  return (
    <Form
      ref={ref}
      action={action}
      replace
      scroll={false}
      className={className}
      onChange={(e) => {
        const el = e.target as HTMLElement;
        if (el instanceof HTMLSelectElement || el.dataset.now !== undefined) submit(0);
      }}
      onInput={(e) => {
        const el = e.target as HTMLElement;
        // `data-draft`: typed into a date or a list, not chosen yet.
        if (el instanceof HTMLInputElement && el.dataset.draft === undefined && el.dataset.now === undefined && (el.type === "search" || el.type === "text")) submit(350);
      }}
    >
      {children}
      {more && (
        <>
          <button type="button" className={cx(btnClass("secondary"), "sm:!hidden")} aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden />{more.label}{more.count > 0 && <b className="tabular-nums">({more.count})</b>}
          </button>
          <div className={cx("ls-more", !open && "max-sm:hidden")}>{more.fields}</div>
        </>
      )}
    </Form>
  );
}
