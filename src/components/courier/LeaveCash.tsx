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
          <dl className="cr-dl"><div data-sum><dt>{t("leaveCash")}</dt><dd>{formatMDL(client.balance)}</dd></div></dl>
          <div className="cr-pad"><button type="button" className="cr-btn" onClick={() => setOpen(true)}>{t("leaveButton")}</button></div>
        </>
      )}
      <PaySheet client={client} cash={cash} open={open} onOpenChange={setOpen} />
    </>
  );
}
