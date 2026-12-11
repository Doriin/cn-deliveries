import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Pencil } from "lucide-react";
import { deleteLeave } from "@/app/actions/company";
import { AddSection } from "@/components/company/AddSection";
import { BackLink } from "@/components/company/CompanyHead";
import { Documents } from "@/components/company/Documents";
import { LeaveForm } from "@/components/company/LeaveForm";
import { DeleteRow, Salary } from "@/components/company/Salary";
import { Badge, LinkButton, PageHeader } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { EMPLOYEE_DOCUMENTS, leaveStatus } from "@/lib/company";
import { fmtDate, fmtDayShort, todayMD } from "@/lib/dates";
import { db } from "@/lib/db";

/** One employee: documents, salary (admins only) and leave. */
export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(OFFICE_ROLES);
  const admin = user.role === "ADMIN";
  const { id } = await params;
  const [t, locale] = await Promise.all([getTranslations("company"), getLocale()]);
  const employee = await db.employee.findUnique({ where: { id }, include: { documents: { where: admin ? {} : { adminOnly: false }, orderBy: { createdAt: "desc" } }, leaves: { orderBy: { startDate: "desc" } } } });
  if (!employee) notFound();
  const [rates, entries] = admin
    ? await Promise.all([
        db.salaryRate.findMany({ where: { employeeId: id }, orderBy: { fromMonth: "desc" } }),
        db.salaryEntry.findMany({ where: { employeeId: id }, orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }] }),
      ])
    : [[], []];
  const today = todayMD();
  const leave = leaveStatus(employee.leaves, employee.leaveDays, today);
  const left = !!employee.leftAt && employee.leftAt.toISOString().slice(0, 10) < today;
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href="/company/staff">{t("staffBack")}</BackLink>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {employee.name}
            {left ? <Badge className="bg-slate-100 text-slate-600">{t("leftOn", { date: fmtDate(employee.leftAt!, locale) })}</Badge> : leave.now && <Badge className="bg-sky-50 text-sky-800">{t(`awayUntil.${leave.now.kind}`, { date: fmtDayShort(leave.now.endDate, locale) })}</Badge>}
          </span>
        }
        subtitle={[employee.position, employee.phone, employee.hiredAt && t("hiredOn", { date: fmtDate(employee.hiredAt, locale) })].filter(Boolean).join(" · ") || undefined}
        actions={<LinkButton variant="secondary" href={`/company/staff/${id}/edit`}><Pencil className="h-4 w-4" aria-hidden />{t("edit")}</LinkButton>}
      />
      {employee.notes && <p className="-mt-2 mb-5 max-w-prose whitespace-pre-line text-sm text-slate-600">{employee.notes}</p>}
      <div className="space-y-5">
        <Documents owner={{ employeeId: id }} docs={employee.documents} kinds={EMPLOYEE_DOCUMENTS} admin={admin} />
        {admin && <Salary employeeId={id} rates={rates} entries={entries} leftAt={employee.leftAt} />}
        <AddSection
          title={t("leaveTitle")}
          aside={t("leaveSummary", { left: leave.left, total: employee.leaveDays, year: today.slice(0, 4) })}
          add={t("leaveAdd")}
          cancel={t("cancel")}
          form={<LeaveForm employeeId={id} />}
        >
          {employee.leaves.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">{t("leaveEmpty")}</p> : (
            <ul className="divide-y divide-slate-100">
              {employee.leaves.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-x-4 px-5 py-2 text-sm sm:flex-nowrap">
                  <span className="w-full tabular-nums text-slate-900 sm:w-48 sm:shrink-0">{fmtDate(l.startDate, locale)} – {fmtDate(l.endDate, locale)}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-600">{t(`leave.${l.kind}`)}{l.note && <span className="text-slate-500"> · {l.note}</span>}</span>
                  <span className="whitespace-nowrap tabular-nums text-slate-900">{t("days", { count: l.days })}</span>
                  <DeleteRow action={deleteLeave} id={l.id} label={t("delete")} message={t("leaveDeleteConfirm")} />
                </li>
              ))}
            </ul>
          )}
        </AddSection>
      </div>
    </div>
  );
}
