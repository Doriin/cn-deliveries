"use client";

import { useState, useTransition, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { logout } from "@/app/actions/auth";
import { reachable } from "@/components/useLiveRefresh";
import { forgetPages } from "./keptPages";
import { outbox } from "./outbox";

/** A driver signs out only once the office has everything they did: what is unsent is sent first. Then the day kept on the phone goes. */
export function SignOut({ user, className, errorClass, children }: { user: string; className: string; errorClass: string; children: ReactNode }) {
  const t = useTranslations("courier");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const leave = () =>
    start(async () => {
      setError(null);
      await outbox.open(user);
      await outbox.flush();
      const count = outbox.state().steps.filter((s) => s.state === "unsent").length;
      if (count) return setError(t("signOutUnsent", { count }));
      if (!(await reachable())) return setError(t("signOutNoSignal"));
      await forgetPages();
      try {
        await logout();
      } catch (e) {
        unstable_rethrow(e);
        setError(t("err.saveFailed"));
      }
    });
  return (
    <>
      <button type="button" className={className} disabled={pending} aria-busy={pending} onClick={leave}>{children}</button>
      {error && <p className={errorClass} role="alert">{error}</p>}
    </>
  );
}
