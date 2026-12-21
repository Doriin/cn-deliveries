import type { Employee } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { saveEmployee } from "@/app/actions/company";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, Field, Input, Select, Textarea } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { db } from "@/lib/db";
import { dateInput } from "@/lib/form";

/** An employee's details. `from`: the account a new file is made for, whose name and phone are filled in. */
export async function EmployeeForm({ employee, from }: { employee?: Employee; from?: string }) {
  const t = await getTranslations("company");
  const tc = await getTranslations("common");
  const tn = await getTranslations("nav");
  const accounts = await db.user.findMany({
    where: { role: { not: "CLIENT" }, OR: [{ active: true, employee: null }, ...(employee?.userId ? [{ id: employee.userId }] : [])] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, phone: true, role: true },
  });
  const account = accounts.find((a) => a.id === from);
  return (
    <Card>
      <ActionForm action={saveEmployee} className="grid gap-x-4 gap-y-5 md:grid-cols-2">
        {employee && <input type="hidden" name="id" value={employee.id} />}
        <Field label={t("name") + " *"}><Input name="name" required autoComplete="off" defaultValue={employee?.name ?? account?.name} /></Field>
        <Field label={t("position")}><Input name="position" autoComplete="off" defaultValue={employee?.position ?? (account ? tn(`role.${account.role}`) : "")} /></Field>
        <Field label={t("phone")}><Input name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="+373 69 123 456" defaultValue={employee?.phone ?? account?.phone ?? ""} /></Field>
        <Field label={t("account")} hint={t("accountHint")}>
          <Select name="userId" defaultValue={employee?.userId ?? account?.id ?? ""}>
            <option value="">{t("accountNone")}</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({tn(`role.${a.role}`)})</option>)}
          </Select>
        </Field>
        <Field label={t("hiredAt")}><DateInput name="hiredAt" defaultValue={dateInput(employee?.hiredAt)} /></Field>
        {employee && <Field label={t("leftAt")} hint={t("leftAtHint")}><DateInput name="leftAt" defaultValue={dateInput(employee.leftAt)} /></Field>}
        <Field label={t("leaveAllowance")}><Input name="leaveDays" inputMode="numeric" required autoComplete="off" defaultValue={employee?.leaveDays ?? 28} /></Field>
        <Field label={tc("notes")} className="md:col-span-2"><Textarea name="notes" rows={2} defaultValue={employee?.notes ?? ""} /></Field>
        <div className="flex justify-end md:col-span-2"><SubmitButton>{tc("save")}</SubmitButton></div>
      </ActionForm>
    </Card>
  );
}
