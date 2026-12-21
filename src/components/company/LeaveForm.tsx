"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { addLeave } from "@/app/actions/company";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, Input, Select } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { countLeaveDays, LEAVE_KINDS } from "@/lib/company";
import { AddForm } from "./AddSection";

/** A period off. The days are counted from the dates; the office lowers them for public holidays. */
export function LeaveForm({ employeeId }: { employeeId: string }) {
  const t = useTranslations("company");
  const tc = useTranslations("common");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const counted = start && end ? countLeaveDays(start, end) : 0;
  const move = (set: (v: string) => void) => (day: string) => { set(day); setTyped(null); };
  return (
    <AddForm action={addLeave} className="grid gap-x-4 gap-y-5 sm:grid-cols-3">
      <input type="hidden" name="employeeId" value={employeeId} />
      <Field label={t("leaveKind")}>
        <Select name="kind">{LEAVE_KINDS.map((k) => <option key={k} value={k}>{t(`leave.${k}`)}</option>)}</Select>
      </Field>
      <Field label={t("leaveFrom") + " *"}><DateInput name="startDate" required value={start} onChange={move(setStart)} /></Field>
      <Field label={t("leaveTo") + " *"}><DateInput name="endDate" required min={start || undefined} value={end} onChange={move(setEnd)} /></Field>
      <Field label={t("leaveDays")} hint={t("leaveDaysHint")}><Input name="days" inputMode="numeric" autoComplete="off" value={typed ?? (counted || "")} onChange={(e) => setTyped(e.target.value)} /></Field>
      <Field label={tc("notes")} className="sm:col-span-2"><Input name="note" autoComplete="off" /></Field>
      <div className="flex justify-end sm:col-span-3"><SubmitButton>{tc("save")}</SubmitButton></div>
    </AddForm>
  );
}
