"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { DocumentKind } from "@prisma/client";
import { addDocument } from "@/app/actions/company";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, Input, Select } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { AddForm } from "./AddSection";
import { FileInput } from "./FileInput";

/** A new document of an employee or a vehicle. `admin`: may keep it from the dispatchers. */
export function DocumentForm({ owner, kinds, admin }: { owner: { employeeId: string } | { vehicleId: string }; kinds: DocumentKind[]; admin: boolean }) {
  const t = useTranslations("company");
  const tc = useTranslations("common");
  const [kind, setKind] = useState(kinds[0]);
  return (
    <AddForm action={addDocument} className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      {Object.entries(owner).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <Field label={t("docKind")}>
        <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
          {kinds.map((k) => <option key={k} value={k}>{t(`doc.${k}`)}</option>)}
        </Select>
      </Field>
      {kind !== "INSPECTION" && <Field label={t("docExpires")}><DateInput name="expiresAt" /></Field>}
      {kind === "OTHER" && <Field label={t("docTitle") + " *"} className="sm:col-span-2"><Input name="title" required autoComplete="off" /></Field>}
      <div className="sm:col-span-2">
        <span className="ui-label">{t("docFiles")}</span>
        <FileInput name="files" multiple accept="application/pdf,image/jpeg,image/png,image/webp" label={t("docFilesPick")} chosen={(count) => t("docFilesCount", { count })} />
      </div>
      {admin && "employeeId" in owner && (
        <label className="flex items-start gap-2.5 text-sm text-slate-700 sm:col-span-2">
          <input type="checkbox" name="adminOnly" className="mt-0.5" />
          <span><span className="font-medium">{t("docAdminOnly")}</span>{kind === "CONTRACT" && <span className="block text-[13px] text-slate-500">{t("docContractHint")}</span>}</span>
        </label>
      )}
      <div className="flex justify-end sm:col-span-2"><SubmitButton>{tc("save")}</SubmitButton></div>
    </AddForm>
  );
}
