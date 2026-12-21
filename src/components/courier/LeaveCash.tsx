"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatMDL } from "@/lib/money";
import { PaySheet, type Payee } from "./PaySheet";

/** At a client: the cash to leave with them, and where to type it. Shows nothing once the client is paid. */
export function LeaveCash({ client, cash }: { client: Payee; cash: number }) {
  const t = useTranslations("courier");
  const [open, setOpen] = useState(false);
  return (
    <>
      {client.balance > 0 && (
        <>
          {/* What the courier can leave from the cash in hand; the whole debt under it when it is more than that. */}
          <dl className="cr-dl">
            {cash > 0 && <div data-sum><dt>{t("leaveCash")}</dt><dd>{formatMDL(Math.min(cash, client.balance))}</dd></div>}
            {cash < client.balance && <div><dt>{t("payOwed")}</dt><dd>{formatMDL(client.balance)}</dd></div>}
          </dl>
          <div className="cr-pad"><button type="button" className="cr-btn" onClick={() => setOpen(true)}>{t("leaveButton")}</button></div>
        </>
      )}
      <PaySheet client={client} cash={cash} open={open} onOpenChange={setOpen} />
    </>
  );
}
