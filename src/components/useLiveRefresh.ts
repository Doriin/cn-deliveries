"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Whether the server answers right now. */
export async function reachable(): Promise<boolean> {
  if (!navigator.onLine) return false;
  try {
    return (await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

/**
 * Keeps a page current: every `seconds` while it is on screen, when it is shown again and when the signal is back. The server
 * is asked first: a refresh that gets no answer makes the browser load the page anew, which without signal ends on its error page.
 */
export function useLiveRefresh(seconds: number, busy?: () => boolean) {
  const router = useRouter();
  const skip = useRef(busy);
  skip.current = busy;
  useEffect(() => {
    let asking = false;
    const idle = () => document.visibilityState === "visible" && !skip.current?.();
    const refresh = async () => {
      if (asking || !idle()) return;
      asking = true;
      const ok = await reachable();
      asking = false;
      if (ok && idle()) router.refresh();
    };
    const id = window.setInterval(refresh, seconds * 1000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [router, seconds]);
}
