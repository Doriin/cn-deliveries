"use client";

import { useLiveRefresh } from "@/components/useLiveRefresh";

/**
 * Keeps the day current like AutoRefresh, but never while a sheet is open:
 * the next stop must not change under a courier who is collecting a signature.
 */
export function HomeRefresh({ seconds = 45 }: { seconds?: number }) {
  useLiveRefresh(seconds, () => !!document.querySelector("[data-vaul-drawer]"));
  return null;
}
