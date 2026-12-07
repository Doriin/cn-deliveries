"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { HandCoins } from "lucide-react";
import { Button } from "@/components/ui";
import { formatMDL } from "@/lib/money";
import { PaySheet, type Payee } from "./PaySheet";

/** At a pickup: the cash to leave with the client, and where to type it. Shows nothing once the client is paid. */
export function LeaveCash({ client, cash }: { client: Payee; cash: number }) {
  const t = useTranslations("courier");
  const [open, setOpen] = useState(false);
  return (
    <>
      {client.balance > 0 && (
        <div className="cr-leave">
          <div className="cr-leave-sum">
            <span>{t("leaveCash")}</span>
            <b>{formatMDL(client.balance)}</b>
          </div>
          <Button type="button" size="lg" className="cr-go cr-leave-btn" onClick={() => setOpen(true)}>
            <HandCoins className="h-5 w-5" aria-hidden />
            <span>{t("leaveButton")}</span>
          </Button>
        </div>
      )}
      <PaySheet client={client} cash={cash} open={open} onOpenChange={setOpen} />
    </>
  );
}
