"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useErrorText } from "@/components/courier/guard";
import { outbox, useOutbox } from "@/components/courier/outbox";
import { Spinner } from "@/components/ui";
import { courierNextStatuses } from "@/lib/courier";
import { lastStep, type Checking } from "@/lib/unsent";
import { CallOffice } from "../../Office";
import { useStepText } from "../../stepText";
import { ParcelActions, type ParcelProps } from "./ParcelActions";

/**
 * What can be done with the parcel now. The server made the page at `rendered`; a step the driver has made since, sent or not,
 * is shown instead of the buttons. `checking`: the office is looking at what they did here. `children`: what the page shows
 * when there is nothing to do.
 */
export function ParcelStep({ id, rendered, checking, actions, children }: { id: string; rendered: number; checking: Checking | null; actions: ParcelProps | null; children?: ReactNode }) {
  const t = useTranslations("courier");
  const errorText = useErrorText();
  const stepText = useStepText();
  const { steps, sending } = useOutbox();
  /** From a tap until the driver has left: the screen must not change under them. */
  const [busy, setBusy] = useState(false);
  const last = busy ? null : lastStep(steps, id, rendered);
  const waiting = last ? (last.state === "held" ? last : null) : checking;

  if (waiting) {
    return (
      <div className="cr-closed">
        <b>{stepText(waiting)}</b>
        <p>{t("checkingParcel")}</p>
        <CallOffice label={t("callOffice")} />
      </div>
    );
  }
  if (!last) return actions ? <ParcelActions key={`${actions.step} ${actions.cod}`} {...actions} onBusy={setBusy} /> : children;

  const cancel = () => (outbox.cancel(last.key) ? toast.success(t("undone")) : toast.error(errorText("undoTooLate")));
  const send = async () => {
    if (!(await outbox.flush())) toast.error(t("notSentYet"), { id: "unsent" });
  };
  return (
    <>
      <div className="cr-closed">
        <b>{stepText(last)}</b>
        {last.state === "unsent" && (
          <>
            <p>{t("unsentHint")}</p>
            <div className="cr-two">
              {outbox.cancellable(last.key) && <button type="button" className="cr-btn" onClick={cancel}>{t("undo")}</button>}
              <button type="button" className="cr-btn" disabled={sending} aria-busy={sending} onClick={send}>{sending && <Spinner className="h-5 w-5" />}{t("sendNow")}</button>
            </div>
          </>
        )}
      </div>
      {/* Not found the first time: the driver may be back at the door before the office knows about it. */}
      {last.to === "FAILED_ATTEMPT" && actions && (
        <ParcelActions key={last.key} {...actions} step={last.key} status="FAILED_ATTEMPT" primary="DELIVERED" others={courierNextStatuses("FAILED_ATTEMPT").filter((x) => x !== "DELIVERED")} onBusy={setBusy} />
      )}
    </>
  );
}
