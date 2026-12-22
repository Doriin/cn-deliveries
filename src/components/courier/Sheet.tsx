"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Drawer } from "vaul";
import { X } from "lucide-react";
import { leaving, sheetStep } from "./history";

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
  /** The step in the phone's history is this sheet's: a screen can hold several sheets. */
  const mine = useRef(false);
  const latest = useRef({ onOpenChange, locked });
  latest.current = { onOpenChange, locked };

  useEffect(() => {
    const own = (on: boolean) => { mine.current = sheetStep.now = on; };
    if (open) {
      opener.current = document.activeElement as HTMLElement | null;
      history.pushState(null, "");
      own(true);
      const back = () => {
        if (!mine.current) return;
        // Not when the app itself goes back to the list after the save.
        if (latest.current.locked && !leaving.now) return history.pushState(null, "");
        own(false);
        latest.current.onOpenChange(false);
      };
      window.addEventListener("popstate", back);
      return () => window.removeEventListener("popstate", back);
    }
    // Closed from the sheet itself: its history step goes too.
    if (mine.current) {
      own(false);
      if (!leaving.now) history.back();
    }
  }, [open]);
  // Left with the sheet open: its step belongs to a screen that is gone.
  useEffect(() => () => { if (mine.current) sheetStep.now = false; }, []);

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
