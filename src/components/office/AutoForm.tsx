"use client";

import { useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "@/components/ui";

/** Filter bar that applies itself: changing a field updates the page, no "Show" button to press. */
export function AutoForm({ children, className }: { children: ReactNode; className?: string }) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const go = (form: HTMLFormElement) => {
    const qs = new URLSearchParams();
    new FormData(form).forEach((v, k) => {
      if (typeof v !== "string" || !v) return;
      qs.set(k, v);
    });
    start(() => router.replace(`${path}?${qs}`, { scroll: false }));
  };
  return (
    <form
      className={className}
      aria-busy={pending}
      // `data-draft`: typed into a date or a list, not chosen yet.
      onChange={(e) => (e.target as HTMLElement).dataset.draft === undefined && go(e.currentTarget)}
      onSubmit={(e) => {
        e.preventDefault();
        go(e.currentTarget);
      }}
    >
      {children}
      {pending && <Spinner className="text-brand-600" />}
    </form>
  );
}
