"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { addRefuel } from "@/app/actions/fuel";
import type { FormState } from "@/components/ActionForm";
import { PhotoInput } from "@/components/PhotoInput";
import { Alert, Button, Input, Spinner } from "@/components/ui";
import { parseLiters } from "@/lib/company";
import { parseMDL } from "@/lib/money";

type Vehicle = { id: string; plate: string; name: string };

/** Sends one fuel receipt. The fields empty after a save, ready for the next one. */
export function RefuelForm({ vehicles, usual }: { vehicles: Vehicle[]; usual: string | null }) {
  const t = useTranslations("courier");
  const te = useTranslations("errors");
  const [state, run, pending] = useActionState<FormState, FormData>(addRefuel, {});
  const [round, setRound] = useState(0);
  const [vehicleId, setVehicleId] = useState(usual);
  const [photo, setPhoto] = useState<File | null>(null);
  const [liters, setLiters] = useState("");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!state.ok) return;
    try {
      navigator.vibrate?.(30);
    } catch {}
    toast.success(t("fuelSaved"));
    setPhoto(null);
    setLiters("");
    setAmount("");
    setRound((n) => n + 1);
    // A new state object arrives after every submit, so this runs once per save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const ready = !!photo && !!vehicleId && parseLiters(liters) !== null && !!parseMDL(amount);
  return (
    <form
      className="cr-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || pending) return;
        const fd = new FormData(e.currentTarget);
        fd.set("vehicleId", vehicleId);
        fd.set("photo", photo);
        startTransition(() => run(fd));
      }}
    >
      <PhotoInput key={round} onChange={setPhoto} label={t("fuelPhoto")} retakeLabel={t("retake")} />
      {vehicles.length > 1 && (
        <div role="group" aria-label={t("fuelVehicle")}>
          <span className="cr-label">{t("fuelVehicle")}</span>
          <div className="cr-opts !mb-0" data-cols="2">
            {vehicles.map((v) => (
              <button key={v.id} type="button" disabled={pending} aria-pressed={v.id === vehicleId} onClick={() => setVehicleId(v.id)} className="cr-opt cr-tap py-2">
                <span className="block">{v.plate}</span>
                <span className="block truncate text-[13px] font-normal opacity-75">{v.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="cr-label" htmlFor="fuel-liters">{t("fuelLiters")}</label>
          <Input id="fuel-liters" name="liters" inputMode="decimal" autoComplete="off" enterKeyHint="next" required readOnly={pending} value={liters} onChange={(e) => setLiters(e.target.value)} className="cr-field cr-field-num w-full" />
        </div>
        <div>
          <label className="cr-label" htmlFor="fuel-amount">{t("fuelAmount")}</label>
          <Input id="fuel-amount" name="amount" inputMode="decimal" autoComplete="off" enterKeyHint="done" required readOnly={pending} value={amount} onChange={(e) => setAmount(e.target.value)} className="cr-field cr-field-num w-full" />
        </div>
      </div>
      {state.error && !pending && <Alert>{te(state.error)}</Alert>}
      <Button type="submit" size="lg" disabled={pending || !ready} aria-busy={pending} className="cr-go">
        {pending && <Spinner className="h-5 w-5" />}
        {t("fuelSave")}
      </Button>
    </form>
  );
}
