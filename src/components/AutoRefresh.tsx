"use client";

import { useLiveRefresh } from "./useLiveRefresh";

/** Keeps an office page current without a reload button, but not under an open dialog or calendar. */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  useLiveRefresh(seconds, () => !!document.querySelector("dialog[open], .ui-pop:popover-open"));
  return null;
}
