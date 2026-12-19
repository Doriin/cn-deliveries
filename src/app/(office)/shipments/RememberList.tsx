"use client";

import { useEffect } from "react";
import { LIST_COOKIE } from "./listMemory";

/** Saves the list's current tab and filters for the rest of the browser session. */
export function RememberList({ query }: { query: string }) {
  useEffect(() => {
    document.cookie = `${LIST_COOKIE}=${encodeURIComponent(query)}; path=/; samesite=lax`;
  }, [query]);
  return null;
}
