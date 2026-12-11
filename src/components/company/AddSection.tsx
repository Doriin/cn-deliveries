"use client";

import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Button } from "@/components/ui";

const CloseContext = createContext<() => void>(() => {});

/** A section of a record: its name, one button that opens the form for a new entry, and the list under it. */
export function AddSection({ title, aside, add, cancel, form, children }: { title: ReactNode; aside?: ReactNode; add: ReactNode; cancel: string; form: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="ui-card">
      <header className="ui-card-head">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2 className="ui-card-title">{title}</h2>
          {aside && <span className="text-[13px] text-slate-500">{aside}</span>}
        </div>
        <Button type="button" variant={open ? "ghost" : "secondary"} size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
          {open ? cancel : add}
        </Button>
      </header>
      {open && <div className="border-b border-slate-200 bg-slate-50/70 p-5"><CloseContext.Provider value={() => setOpen(false)}>{form}</CloseContext.Provider></div>}
      {children}
    </section>
  );
}

/** A row with a "change" button at its end; the form opens under the row and closes once saved. */
export function EditRow({ change, cancel, form, children }: { change: string; cancel: string; form: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {children}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ml-auto text-[13px] font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900">{open ? cancel : change}</button>
      </div>
      {open && <div className="my-3 rounded-xl bg-slate-50 p-4"><CloseContext.Provider value={() => setOpen(false)}>{form}</CloseContext.Provider></div>}
    </>
  );
}

/** A form inside AddSection or EditRow: it closes once saved, and opens fresh the next time. */
export function AddForm(props: Omit<ComponentProps<typeof ActionForm>, "onSuccess">) {
  return <ActionForm {...props} onSuccess={useContext(CloseContext)} />;
}
