"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ServiceKind } from "@prisma/client";
import { addService } from "@/app/actions/company";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, Input, Select } from "@/components/ui";
import { AddForm } from "./AddSection";

/** One year later, the usual validity of a technical inspection; the office corrects it when the report says otherwise. */
const yearLater = (day: string) => (/^\d{4}-/.test(day) ? `${Number(day.slice(0, 4)) + 1}${day.slice(4).replace("-02-29", "-02-28")}` : "");

/** A technical inspection or an oil change that was done. */
export function ServiceForm({ vehicleId, today }: { vehicleId: string; today: string }) {
  const t = useTranslations("company");
  const tc = useTranslations("common");
  const [kind, setKind] = useState<ServiceKind>("INSPECTION");
  const [done, setDone] = useState(today);
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <AddForm action={addService} className="grid gap-x-4 gap-y-5 sm:grid-cols-3">
      <input type="hidden" name="vehicleId" value={vehicleId} />
      <Field label={t("serviceKind")}>
        <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value as ServiceKind)}>
          <option value="INSPECTION">{t("service.INSPECTION")}</option>
          <option value="OIL_CHANGE">{t("service.OIL_CHANGE")}</option>
        </Select>
      </Field>
      <Field label={t("serviceDone") + " *"}><Input type="date" name="doneAt" required max={today} value={done} onChange={(e) => setDone(e.target.value)} /></Field>
      {kind === "INSPECTION" && <Field label={t("serviceUntil") + " *"}><Input type="date" name="validUntil" required min={done || undefined} value={typed ?? yearLater(done)} onChange={(e) => setTyped(e.target.value)} /></Field>}
      <Field label={t("serviceKm")}><Input name="odometerKm" inputMode="numeric" autoComplete="off" /></Field>
      <Field label={tc("notes")} className={kind === "INSPECTION" ? "sm:col-span-2" : "sm:col-span-3"}><Input name="note" autoComplete="off" /></Field>
      <div className="flex justify-end sm:col-span-3"><SubmitButton>{tc("save")}</SubmitButton></div>
    </AddForm>
  );
}
