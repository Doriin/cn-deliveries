"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { openedForward } from "./BackLink";

/**
 * A screen opened from a list slides in from the right (see courier.css, .cr-screen). Used by the templates, which are
 * new on every screen change; `under` are the paths this one slides in. Going back does not slide.
 */
export function Push({ under, children }: { under: string[]; children: ReactNode }) {
  const path = usePathname();
  const [push] = useState(() => under.some((p) => path.startsWith(p)) && openedForward(path));
  return <div className="cr-screen" data-push={push || undefined}>{children}</div>;
}
