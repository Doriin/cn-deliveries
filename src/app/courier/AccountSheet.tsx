"use client";

import { useState, type ReactNode } from "react";
import { Sheet } from "@/components/courier/Sheet";

/** Language and log out live behind the courier's initials. */
export function AccountSheet({ initials, name, title, closeLabel, children }: { initials: string; name: string; title: string; closeLabel: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={title} aria-haspopup="dialog" onClick={() => setOpen(true)} className="cr-ib cr-me">
        <span>{initials}</span>
      </button>
      <Sheet open={open} onOpenChange={setOpen} title={name} closeLabel={closeLabel}>{children}</Sheet>
    </>
  );
}
