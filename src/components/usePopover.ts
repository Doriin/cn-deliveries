"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * A panel that belongs to a field: drawn in the browser's top layer, so no scrolling table or dialog cuts it off, placed
 * under the field or above it when there is more room there. Closes on Escape and on a press outside.
 */
export function usePopover<A extends HTMLElement, P extends HTMLElement>({ matchWidth = false }: { /** At least as wide as the field. */ matchWidth?: boolean } = {}) {
  const anchor = useRef<A>(null);
  const panel = useRef<P>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const p = panel.current;
    if (!a || !p) return;
    if (matchWidth) p.style.minWidth = `${a.width}px`;
    const below = innerHeight - a.bottom - 14;
    const up = p.scrollHeight > below && a.top > below;
    p.style.maxHeight = `${Math.max(140, up ? a.top - 14 : below)}px`;
    p.style.left = `${Math.max(8, Math.min(a.left, innerWidth - p.offsetWidth - 8))}px`;
    p.style.top = up ? "auto" : `${a.bottom + 6}px`;
    p.style.bottom = up ? `${innerHeight - a.top + 6}px` : "auto";
    p.dataset.side = up ? "up" : "down";
  }, [matchWidth]);

  // After every render: the panel may be drawn only later than `open`, once there is something in it.
  useLayoutEffect(() => {
    const p = panel.current;
    if (!open || !p || p.matches(":popover-open")) return;
    p.showPopover();
    place();
  });

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const at = e.target as Node;
      if (!anchor.current?.contains(at) && !panel.current?.contains(at)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Only the panel closes, not the dialog it may be in.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", esc, true);
    addEventListener("scroll", place, { capture: true, passive: true });
    addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", esc, true);
      removeEventListener("scroll", place, { capture: true });
      removeEventListener("resize", place);
    };
  }, [open, place]);

  return { anchor, panel, open, setOpen, close, place };
}

/** Sets a field's value the way typing does, so the form around it (filters that apply themselves) hears the change. */
export function typeInto(input: HTMLInputElement | null, value: string) {
  if (!input || input.value === value) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
