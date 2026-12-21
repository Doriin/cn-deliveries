import type { CompanyDocument, DocumentKind } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { FileText, Lock, Trash2 } from "lucide-react";
import { changeDocument } from "@/app/actions/company";
import { ConfirmSubmit } from "@/app/(office)/shipments/[id]/ConfirmSubmit";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, Input } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { currentDocuments } from "@/lib/company";
import { dateInput } from "@/lib/form";
import { AddForm, AddSection, EditRow } from "./AddSection";
import { DocumentForm } from "./DocumentForm";
import { Expires } from "./Expires";

/** The documents of an employee or a vehicle. The page reads only the ones this user may see. */
export async function Documents({ owner, docs, kinds, admin }: { owner: { employeeId: string } | { vehicleId: string }; docs: CompanyDocument[]; kinds: DocumentKind[]; admin: boolean }) {
  const t = await getTranslations("company");
  const tc = await getTranslations("common");
  // A document replaced by a newer one stays in the list, but its old date no longer asks for attention.
  const current = new Set(currentDocuments(docs).map((d) => d.id));
  return (
    <AddSection title={t("documents")} add={t("docAdd")} cancel={t("cancel")} form={<DocumentForm owner={owner} kinds={kinds} admin={admin} />}>
      {docs.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">{t("docEmpty")}</p> : (
        <ul className="divide-y divide-slate-100">
          {docs.map((d) => {
            const name = d.kind === "OTHER" ? d.title : t(`doc.${d.kind}`);
            return (
              <li key={d.id} className="px-5 py-3">
                <EditRow
                  change={t("change")}
                  cancel={t("cancel")}
                  form={
                    <AddForm action={changeDocument} className="grid gap-4 sm:grid-cols-2">
                      <input type="hidden" name="id" value={d.id} />
                      {d.kind === "OTHER" && <Field label={t("docTitle")}><Input name="title" required autoComplete="off" defaultValue={d.title ?? ""} /></Field>}
                      {d.kind !== "INSPECTION" && <Field label={t("docExpires")}><DateInput name="expiresAt" defaultValue={dateInput(d.expiresAt)} /></Field>}
                      {admin && d.employeeId && (
                        <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 sm:col-span-2"><input type="checkbox" name="adminOnly" defaultChecked={d.adminOnly} />{t("docAdminOnly")}</label>
                      )}
                      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                        {(d.kind !== "INSPECTION" || (admin && d.employeeId)) && <SubmitButton variant="secondary" size="sm" name="op" value="save">{tc("save")}</SubmitButton>}
                        <ConfirmSubmit variant="ghost" size="sm" name="op" value="delete" formNoValidate message={t("docDeleteConfirm", { name: name ?? "" })} className="text-red-700"><Trash2 className="h-3.5 w-3.5" aria-hidden />{t("delete")}</ConfirmSubmit>
                      </div>
                    </AddForm>
                  }
                >
                  <FileText className="h-[18px] w-[18px] shrink-0 text-slate-400" aria-hidden />
                  <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
                    <div className="flex items-center gap-1.5 font-medium text-slate-900">
                      <span className="truncate">{name}</span>
                      {d.adminOnly && <span title={t("docAdminOnly")}><Lock className="h-3.5 w-3.5 text-slate-400" aria-label={t("docAdminOnly")} /></span>}
                    </div>
                    <div className="text-[13px]">
                      {current.has(d.id) ? <Expires date={d.expiresAt} /> : <span className="text-slate-400">{t("docReplaced")}</span>}
                    </div>
                  </div>
                  <span className="flex gap-3 pl-[34px] text-[13px] sm:pl-0">
                    {d.files.map((f, i) => <a key={f} href={`/api/files/${f}`} target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline">{d.files.length > 1 ? t("docPage", { n: i + 1 }) : t("open")}</a>)}
                  </span>
                </EditRow>
              </li>
            );
          })}
        </ul>
      )}
    </AddSection>
  );
}
