"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { addRefuel } from "@/app/actions/fuel";
import type { FormState } from "@/components/ActionForm";
import { PhotoInput } from "@/components/PhotoInput";
import { guard, useErrorText } from "@/components/courier/guard";
import { Spinner } from "@/components/ui";
import { useSendKey } from "@/components/useSendKey";
import { parseLiters } from "@/lib/company";
import { parseMDL } from "@/lib/money";
import { SEND_KEY } from "@/lib/sendKey";
import { vibrate } from "@/lib/vibrate";

type Vehicle = { id: string; plate: string; name: string };

const refuelAction = guard(addRefuel);

/** Sends one fuel receipt. The fields empty after a save, ready for the next one. */
export function RefuelForm({ vehicles, usual }: { vehicles: Vehicle[]; usual: string | null }) {
  const t = useTranslations("courier");
  const errorText = useErrorText();
  const [state, run, pending] = useActionState<FormState, FormData>(refuelAction, {});
  const [round, setRound] = useState(0);
  const [vehicleId, setVehicleId] = useState(usual);
  const [photo, setPhoto] = useState<File | null>(null);
  const [liters, setLiters] = useState("");
  const [amount, setAmount] = useState("");
  const sendKey = useSendKey();

  useEffect(() => {
    if (state.ok || state.error === "alreadySaved") sendKey.renew();
    if (!state.ok) return;
    vibrate();
    toast.success(t("fuelSaved"));
    setPhoto(null);
    setLiters("");
    setAmount("");
    setRound((n) => n + 1);
    // A new state object arrives after every submit, so this runs once per save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // The button says what is still missing, one thing at a time.
  const missing =
    !photo ? t("fuelNeedPhoto")
    : !vehicleId ? t("fuelNeedVehicle")
    : parseLiters(liters) === null || !liters.trim() ? t("fuelNeedLiters")
    : !parseMDL(amount) ? t("fuelNeedAmount")
    : null;
  const ready = !missing;
  return (
    <form
      className="cr-form cr-pad"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!photo || !vehicleId || !ready || pending) return;
        const fd = new FormData(e.currentTarget);
        fd.set("vehicleId", vehicleId);
        fd.set("photo", photo);
        fd.set(SEND_KEY, sendKey.get());
        startTransition(() => run(fd));
      }}
    >
      <PhotoInput key={round} onChange={setPhoto} label={t("fuelPhoto")} retakeLabel={t("retake")} />
      {vehicles.length > 1 && (
        <div role="group" aria-label={t("fuelVehicle")} className="cr-opts">
          {vehicles.map((v) => (
            <button key={v.id} type="button" disabled={pending} aria-pressed={v.id === vehicleId} onClick={() => setVehicleId(v.id)} className="cr-opt">
              <span>{v.plate}<small>{v.name}</small></span>
            </button>
          ))}
        </div>
      )}
      <div className="cr-opts">
        <label>
          <span>{t("fuelLiters")}</span>
          <input className="cr-input" data-big name="liters" inputMode="decimal" autoComplete="off" enterKeyHint="next" readOnly={pending} value={liters} onChange={(e) => setLiters(e.target.value)} />
        </label>
        <label>
          <span>{t("fuelAmount")}</span>
          <input className="cr-input" data-big name="amount" inputMode="decimal" autoComplete="off" enterKeyHint="done" readOnly={pending} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      </div>
      {state.error && !pending && <p className="cr-error" role="alert">{errorText(state.error)}</p>}
      <button className="cr-btn" data-go disabled={pending || !ready} aria-busy={pending}>
        {pending && <Spinner className="h-5 w-5" />}
        {missing ?? t("fuelSave")}
      </button>
    </form>
  );
}
