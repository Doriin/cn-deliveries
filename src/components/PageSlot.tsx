"use client";

import type { ReactNode } from "react";

/**
 * The place of a page inside its layout's <main>. On a slow line the page's part can arrive after the layout's: React then
 * waits for it here, in a component. Waiting inside the <main> tag itself makes it lose its place in the HTML and build the
 * whole screen again (hydration error).
 */
export function PageSlot({ children }: { children: ReactNode }) {
  return children;
}
