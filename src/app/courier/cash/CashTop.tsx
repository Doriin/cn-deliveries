"use client";

import { useTranslations } from "next-intl";
import { useOutbox } from "@/components/courier/outbox";
import { formatMDL } from "@/lib/money";
import { cashNow, type Checking } from "@/lib/unsent";
import { TabTop } from "../CourierTop";

/** The cash in the driver's pocket, and which part of it the office does not see yet. */
export function CashTop({ cashHeld, checking, rendered }: { cashHeld: number; checking: Checking[]; rendered: number }) {
  const t = useTranslations("courier");
  const cash = cashNow({ cashHeld, checking }, useOutbox().steps, rendered);
  return (
    <>
      <TabTop title={formatMDL(cash.total)} sub={t("cashSub")} />
      {cash.unsent > 0 && <p className="cr-note" role="status">{t("cashUnsent", { amount: formatMDL(cash.unsent) })}</p>}
      {cash.checking > 0 && <p className="cr-note" role="status">{t("cashChecking", { amount: formatMDL(cash.checking) })}</p>}
    </>
  );
}
