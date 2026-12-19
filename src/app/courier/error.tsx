"use client";

import { startTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { CallOffice } from "./Office";

/** A screen that failed to open, in the app's own look: try again, go back to the deliveries, or call the office. */
export default function CourierError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("courier");
  const router = useRouter();
  const path = usePathname();
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <>
      <header className="cr-top" data-sub>
        <Link href="/courier" aria-label={t("back")} className="cr-ib cr-back" onClick={(e) => path === "/courier" && (e.preventDefault(), retry())}>
          <ArrowLeft aria-hidden />
        </Link>
        <h1>{t("navDeliver")}</h1>
      </header>
      <div className="cr-none" role="alert">
        <b>{t("crashTitle")}</b>
        {t("crashHint")}
        <div className="cr-stack">
          <button type="button" className="cr-btn" data-go onClick={retry}>{t("tryAgain")}</button>
          {path !== "/courier" && <Link href="/courier" className="cr-btn">{t("backToDeliveries")}</Link>}
          <CallOffice label={t("callOffice")} />
        </div>
      </div>
    </>
  );
}
