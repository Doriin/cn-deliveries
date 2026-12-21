"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { claimShipment } from "@/app/actions/courier";
import type { FormState } from "@/components/ActionForm";
import { guard, PARCEL_CHANGED, useErrorText } from "@/components/courier/guard";
import { reloadUnderSheet } from "@/components/courier/history";
import { Sheet } from "@/components/courier/Sheet";
import { Spinner } from "@/components/ui";
import { vibrate } from "@/lib/vibrate";

const claimAction = guard(claimShipment);

/**
 * Taking a parcel that is not on the courier's list. One that is with another courier is taken only after asking;
 * one that nobody has and that still waits at its sender can be taken and picked up in one tap.
 */
export function Claim({ id, from, fromName, canPickUp }: { id: string; from: string | null; fromName: string | null; canPickUp: boolean }) {
  const t = useTranslations("courier");
  const errorText = useErrorText();
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [pickUp, setPickUp] = useState(false);
  const said = useRef({ t, errorText, router });
  said.current = { t, errorText, router };
  // Said as the answer arrives: once the parcel is the courier's, this part of the screen is replaced.
  const [, run, pending] = useActionState<FormState, FormData>(async (prev, form) => {
    const state = await claimAction(prev, form);
    const { t, errorText, router } = said.current;
    if (state.ok) {
      vibrate();
      toast.success(t(form.get("pickUp") ? "done.PICKED_UP" : "claimed"));
    } else if (state.error) {
      toast.error(errorText(state.error));
      if (PARCEL_CHANGED.includes(state.error)) reloadUnderSheet(router);
    }
    setAsk(false);
    return state;
  }, {});

  const claim = (andPickUp = false) => {
    if (pending) return;
    const fd = new FormData();
    fd.set("id", id);
    if (from) fd.set("from", from);
    if (andPickUp) fd.set("pickUp", "1");
    setPickUp(andPickUp);
    startTransition(() => run(fd));
  };
  const spin = (on: boolean) => pending && on && <Spinner className="h-5 w-5" />;

  return (
    <>
      <p className="cr-closed">{fromName ? t("assignedTo", { name: fromName }) : t("unassigned")}</p>
      <div className="cr-bar">
        {canPickUp ? (
          <>
            <button type="button" className="cr-btn" disabled={pending} aria-busy={pending && !pickUp} onClick={() => claim()}>{spin(!pickUp)}{t("takeParcel")}</button>
            <button type="button" className="cr-btn" data-go disabled={pending} aria-busy={pending && pickUp} onClick={() => claim(true)}>{spin(pickUp)}{t("takeAndPickUp")}</button>
          </>
        ) : (
          <button type="button" className="cr-btn" data-go disabled={pending} aria-busy={pending} onClick={() => (fromName ? setAsk(true) : claim())}>{spin(!ask)}{t("takeParcel")}</button>
        )}
      </div>
      {fromName && (
        <Sheet open={ask} onOpenChange={(o) => !pending && setAsk(o)} locked={pending} title={t("claimTitle")} closeLabel={t("close")}>
          <div className="cr-form">
            <p className="cr-ask">{t("claimAsk", { name: fromName })}</p>
            <div className="cr-two">
              <button type="button" className="cr-btn" disabled={pending} onClick={() => setAsk(false)}>{t("no")}</button>
              <button type="button" className="cr-btn" data-go disabled={pending} aria-busy={pending} onClick={() => claim()}>{spin(true)}{t("claimYes")}</button>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}
