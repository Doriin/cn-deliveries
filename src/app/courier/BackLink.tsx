"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { leaving, sheetStep } from "@/components/courier/history";
import { opensWithoutSignal } from "@/components/courier/keptPages";

type Router = ReturnType<typeof useRouter>;

/** Screens visited, the current one last. */
let trail: string[] = [];
/** How far each screen was scrolled, so a list comes back where it was. */
const scrolled = new Map<string, number>();
/** A list to reload when the app comes back to it after a save. */
let reloadOn: string | null = null;

/** Called once, from the tab bar, which stays on while the screens change. */
export function useTrail() {
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    const keep = () => scrolled.set(location.pathname, window.scrollY);
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, []);
  useEffect(() => {
    if (trail.at(-1) === path) return;
    leaving.now = false;
    const back = trail.at(-2) === path;
    trail = back ? trail.slice(0, -1) : [...trail, path];
    if (back && scrolled.get(path)) {
      const y = scrolled.get(path)!;
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
    if (reloadOn === path) {
      reloadOn = null;
      router.refresh();
    }
  }, [path, router]);
}

/** Whether the screen at `path` is being opened from another one (not gone back to, and not the app's first screen). */
export const openedForward = (path: string) => trail.length > 0 && trail.at(-1) !== path && trail.at(-2) !== path;

/** A tab or a client stop: a list worth going back to. */
const isList = (path: string) => /^\/courier(\/(pickups(\/[^/]+)?|depot|cash|fuel))?$/.test(path);

/** Where going back leads when it is a list, or the given screen when it is one. */
const backTo = (fallback: string | null) => {
  const prev = trail.at(-2);
  return prev && (prev === fallback || isList(prev)) ? prev : null;
};

/**
 * After a save: back to the list the courier came from the way the phone goes back (past an open sheet's own history
 * step), so it keeps its place and is reloaded there; otherwise straight to `to`. With `reload` false (no signal) the list
 * must be one the app still holds or the phone keeps: without one the courier stays where they are, and the answer is false.
 */
export function leaveFor(router: Router, to: string, reload = true): boolean {
  const prev = backTo(to);
  if (!prev && !reload && !opensWithoutSignal(to)) return false;
  leaving.now = true;
  if (prev) {
    if (reload) reloadOn = prev;
    history.go(sheetStep.now ? -2 : -1);
  } else router.replace(to);
  return true;
}

/** The arrow on a screen opened from a list; the whole top row is the link. Coming from a list it goes back like the phone does, so the list stays where it was scrolled. */
export function BackLink({ href, label }: { href: string | null; label: string }) {
  const router = useRouter();
  return (
    <Link
      href={href ?? "/courier"}
      aria-label={label}
      className="cr-ib cr-back"
      onClick={(e) => {
        if (href !== null && !backTo(href)) return;
        e.preventDefault();
        router.back();
      }}
    >
      <ArrowLeft aria-hidden />
    </Link>
  );
}
