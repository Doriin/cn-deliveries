import type { SalaryEntry, SalaryRate } from "@prisma/client";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronRight, Trash2 } from "lucide-react";
import { addSalaryEntry, deleteSalary, deleteSalaryEntry, saveSalary } from "@/app/actions/company";
import { ConfirmSubmit } from "@/app/(office)/shipments/[id]/ConfirmSubmit";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, Field, Input, Select, cx } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { SALARY_KINDS, salaryFor, salaryMonths } from "@/lib/company";
import { fmtDayShort, fmtMonth, shiftMonth, todayMD } from "@/lib/dates";
import { baniToInput, formatMDL } from "@/lib/money";
import { AddForm, AddSection } from "./AddSection";

const monthOf = (d: Date) => d.toISOString().slice(0, 7);

/** An employee's salary and what was paid for each month. Rendered for admins only. */
export async function Salary({ employee, rates, entries }: { employee: { id: string; hiredAt: Date | null; leftAt: Date | null }; rates: SalaryRate[]; entries: SalaryEntry[] }) {
  const t = await getTranslations("company");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const today = todayMD();
  const thisMonth = today.slice(0, 7);
  const months = salaryMonths(rates, entries, thisMonth, employee);
  const now = salaryFor(rates, thisMonth);
  const ahead = rates.filter((r) => monthOf(r.fromMonth) > thisMonth).sort((a, b) => a.fromMonth.getTime() - b.fromMonth.getTime())[0];
  const name = (month: string) => fmtMonth(month, locale);
  // Salaries are usually paid at the start of the next month, so last month is offered while something is left of it.
  const last = shiftMonth(thisMonth, -1);
  const forMonth = (months.find((m) => m.month === last)?.left ?? 0) > 0 ? last : thisMonth;
  const monthOptions = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => shiftMonth(thisMonth, to - i)).map((m) => <option key={m} value={m}>{name(m)}</option>);

  const rateForm = (
    <ActionForm key={rates.map((r) => `${r.id}${r.amount}`).join()} action={saveSalary} className="grid items-end gap-4 sm:grid-cols-[12rem_14rem_auto]">
      <input type="hidden" name="employeeId" value={employee.id} />
      <Field label={t("salaryAmount")}><Input name="amount" inputMode="decimal" autoComplete="off" required className="w-full tabular-nums" defaultValue={now ? baniToInput(now) : ""} /></Field>
      <Field label={t("salaryFrom")}><Select name="month" defaultValue={thisMonth}>{monthOptions(-24, 2)}</Select></Field>
      <div><SubmitButton variant={rates.length ? "secondary" : "primary"}>{tc("save")}</SubmitButton></div>
    </ActionForm>
  );

  if (rates.length === 0 && entries.length === 0) {
    return (
      <Card title={t("salary")}>
        <p className="mb-4 text-sm text-slate-500">{t("salaryEmpty")}</p>
        {rateForm}
      </Card>
    );
  }

  return (
    <AddSection
      title={t("salary")}
      aside={[now > 0 && t("salaryNow", { amount: formatMDL(now) }), ahead && t("salaryNext", { amount: formatMDL(ahead.amount), month: name(monthOf(ahead.fromMonth)) })].filter(Boolean).join(" · ")}
      add={t("payAdd")}
      cancel={t("cancel")}
      form={
        <AddForm action={addSalaryEntry} className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="employeeId" value={employee.id} />
          <Field label={t("payKind")}><Select name="kind">{SALARY_KINDS.map((k) => <option key={k} value={k}>{t(`pay.${k}`)}</option>)}</Select></Field>
          <Field label={t("payAmount") + " *"}><Input name="amount" inputMode="decimal" autoComplete="off" required className="w-full tabular-nums" /></Field>
          <Field label={t("payMonth")}><Select name="month" defaultValue={forMonth}>{monthOptions(-24, 1)}</Select></Field>
          <Field label={t("payDate")}><DateInput name="paidAt" required defaultValue={today} /></Field>
          <Field label={tc("notes")} className="sm:col-span-2 lg:col-span-3"><Input name="note" autoComplete="off" /></Field>
          <div className="flex items-end justify-end"><SubmitButton>{tc("save")}</SubmitButton></div>
        </AddForm>
      }
    >
      <ul className="divide-y divide-slate-100">
        {months.map((m, i) => (
          <li key={m.month}>
            <details className="group" open={i === 0}>
              <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 px-5 py-2.5 text-sm transition-colors duration-150 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ease-out group-open:rotate-90" aria-hidden />
                <span className="w-36 font-medium text-slate-900 first-letter:uppercase">{name(m.month)}</span>
                <span className="basis-full text-[13px] tabular-nums text-slate-500 sm:flex-1 sm:basis-0 sm:whitespace-nowrap">{[t("monthPaid", { paid: formatMDL(m.paid), salary: formatMDL(m.salary) }), m.days && t("monthDays", m.days), m.bonus > 0 && t("monthBonus", { amount: formatMDL(m.bonus) })].filter(Boolean).join(" · ")}</span>
                <span className={cx("whitespace-nowrap tabular-nums", m.left === 0 ? "text-emerald-700" : "font-semibold text-slate-900")}>
                  {m.left === 0 ? t("monthDone") : m.left > 0 ? t("monthLeft", { amount: formatMDL(m.left) }) : t("monthOver", { amount: formatMDL(-m.left) })}
                </span>
              </summary>
              {m.entries.length === 0 ? <p className="pb-4 pl-5 pr-5 sm:pl-12 text-[13px] text-slate-500">{t("monthEmpty")}</p> : (
                <ul className="pb-2 pl-5 pr-5 sm:pl-12">
                  {m.entries.map((e) => (
                    <li key={e.id} className="flex items-center gap-4 py-1 text-sm">
                      <span className="w-16 shrink-0 whitespace-nowrap text-[13px] tabular-nums text-slate-500">{fmtDayShort(e.paidAt, locale)}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-700">{t(`pay.${e.kind}`)}{e.note && <span className="text-slate-500"> · {e.note}</span>}</span>
                      <span className="whitespace-nowrap tabular-nums text-slate-900">{e.kind === "DEDUCTION" && "−"}{formatMDL(e.amount, { fixed: true })}</span>
                      <DeleteRow action={deleteSalaryEntry} id={e.id} label={t("delete")} message={t("payDeleteConfirm", { amount: formatMDL(e.amount) })} />
                    </li>
                  ))}
                </ul>
              )}
            </details>
          </li>
        ))}
      </ul>
      <details className="border-t border-slate-100 px-5 py-3">
        <summary className="inline-flex cursor-pointer list-none text-[13px] font-medium text-brand-700 hover:underline [&::-webkit-details-marker]:hidden">{t("salaryChange")}</summary>
        <div className="py-3">
          {rateForm}
          {rates.length > 0 && (
            <ul className="mt-4 max-w-md">
              {rates.map((r) => (
                <li key={r.id} className="flex items-center gap-4 py-1 text-sm">
                  <span className="flex-1 text-slate-600">{t("salarySince", { month: name(monthOf(r.fromMonth)) })}</span>
                  <span className="tabular-nums text-slate-900">{formatMDL(r.amount, { fixed: true })}</span>
                  <DeleteRow action={deleteSalary} id={r.id} label={t("delete")} message={t("salaryDeleteConfirm")} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </AddSection>
  );
}

/** A small "delete" at the end of a row, which asks first. */
export function DeleteRow({ action, id, label, message }: { action: typeof deleteSalary; id: string; label: string; message: string }) {
  return (
    <ActionForm action={action}>
      <input type="hidden" name="id" value={id} />
      <ConfirmSubmit variant="ghost" size="sm" message={message} aria-label={label} title={label} className="!px-2 text-slate-400 hover:text-red-700"><Trash2 className="h-4 w-4" aria-hidden /></ConfirmSubmit>
    </ActionForm>
  );
}
