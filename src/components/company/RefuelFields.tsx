"use client";

import { useTranslations } from "next-intl";
import { Field, Input, Select } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { FileInput } from "./FileInput";

type Refuel = { day: string; liters: string; amount: string; driverId: string | null };

/** The fields of one refuel, as the office adds or corrects it. */
export function RefuelFields({ refuel, today, drivers, receipt }: { refuel: Refuel; today: string; drivers: { id: string; name: string }[]; receipt?: boolean }) {
  const t = useTranslations("company");
  return (
    <>
      <Field label={t("refuelDay")}><DateInput name="day" required max={today} defaultValue={refuel.day} /></Field>
      <Field label={t("liters") + " *"}><Input name="liters" inputMode="decimal" autoComplete="off" required className="w-full tabular-nums" defaultValue={refuel.liters} /></Field>
      <Field label={t("payAmount") + " *"}><Input name="amount" inputMode="decimal" autoComplete="off" required className="w-full tabular-nums" defaultValue={refuel.amount} /></Field>
      <Field label={t("refuelDriver")}>
        <Select name="driverId" defaultValue={refuel.driverId ?? ""}>
          <option value="">—</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </Field>
      <div className="sm:col-span-2 lg:col-span-3">
        <span className="ui-label">{t("receipt")}</span>
        <FileInput name="photo" accept="image/jpeg,image/png,image/webp" label={receipt ? t("receiptReplace") : t("receiptPick")} chosen={String} />
      </div>
    </>
  );
}
