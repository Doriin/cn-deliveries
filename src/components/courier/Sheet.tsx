"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Drawer } from "vaul";
import { X } from "lucide-react";
import { leaving } from "./history";

/**
 * Bottom sheet for the courier app. Only the handle drags it, so scrolling a form or signing never moves the sheet.
 * It is drawn outside the courier layout (a portal), so it takes the app's colours by itself: see courier.css.
 * An open sheet is a step in the phone's history: the back gesture closes it instead of leaving the screen.
 * It takes the focus when it opens and gives it back to what opened it.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  closeLabel,
  leading,
  locked,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  closeLabel: string;
  leading?: ReactNode;
  /** While saving: the sheet can't be swiped or tapped away. */
  locked?: boolean;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  /** The history step this sheet added and has not taken back yet. */
  const step = useRef(false);
  const latest = useRef({ onOpenChange, locked });
  latest.current = { onOpenChange, locked };

  useEffect(() => {
    if (open) {
      opener.current = document.activeElement as HTMLElement | null;
      history.pushState({ crSheet: true }, "");
      step.current = true;
      const back = () => {
        if (!step.current) return;
        if (latest.current.locked) return history.pushState({ crSheet: true }, "");
        step.current = false;
        latest.current.onOpenChange(false);
      };
      window.addEventListener("popstate", back);
      return () => window.removeEventListener("popstate", back);
    }
    // Closed from the sheet itself: its history step goes too.
    if (step.current) {
      step.current = false;
      if (history.state?.crSheet && !leaving.now) history.back();
    }
  }, [open]);

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} handleOnly dismissible={!locked}>
      <Drawer.Portal>
        <Drawer.Overlay className="cr-sheet-overlay" />
        <Drawer.Content
          ref={content}
          aria-describedby={undefined}
          className="cr-sheet"
          onOpenAutoFocus={() => requestAnimationFrame(() => content.current?.focus({ preventScroll: true }))}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
          }}
        >
          <Drawer.Handle preventCycle className="cr-sheet-handle" />
          <div className="cr-sheet-head">
            {leading}
            <Drawer.Title>{title}</Drawer.Title>
            <Drawer.Close asChild>
              <button type="button" aria-label={closeLabel} className="cr-ib">
                <X aria-hidden />
              </button>
            </Drawer.Close>
          </div>
          <div className="cr-sheet-body">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
