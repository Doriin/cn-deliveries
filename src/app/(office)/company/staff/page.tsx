import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Plus, Users } from "lucide-react";
import { RowLink } from "@/app/(office)/shipments/RowLink";
import { CompanyHead } from "@/components/company/CompanyHead";
import { Expires } from "@/components/company/Expires";
import { Badge, Card, EmptyState, LinkButton, Table, Td, Th, cx } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { currentDocuments, expiry, leaveStatus, salaryMonths } from "@/lib/company";
import { visibleDocuments } from "@/lib/companyData";
import { fmtDate, fmtDayShort, todayMD } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";

/** Everyone who works for the company. Salaries are loaded and shown for admins only. */
export default async function StaffPage() {
  const user = await requireUser(OFFICE_ROLES);
  const admin = user.role === "ADMIN";
  const [t, locale] = await Promise.all([getTranslations("company"), getLocale()]);
  const [employees, rates, entries, accounts] = await Promise.all([
    db.employee.findMany({ orderBy: { name: "asc" }, include: { documents: true, leaves: true } }),
    admin ? db.salaryRate.findMany() : [],
    admin ? db.salaryEntry.findMany() : [],
    db.user.findMany({ where: { active: true, role: { in: ["COURIER", "DISPATCHER"] }, employee: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const today = todayMD();
  const thisMonth = today.slice(0, 7);
  const rows = employees
    .map((e) => {
      const left = !!e.leftAt && e.leftAt.toISOString().slice(0, 10) < today;
      const own = salaryMonths(rates.filter((r) => r.employeeId === e.id), entries.filter((x) => x.employeeId === e.id), thisMonth, e.leftAt?.toISOString().slice(0, 7));
      const warn = left ? null : visibleDocuments(currentDocuments(e.documents), user.role)
        .filter((d) => ["soon", "expired"].includes(expiry(d.expiresAt)))
        .sort((a, b) => a.expiresAt!.getTime() - b.expiresAt!.getTime())[0] ?? null;
      return { ...e, left, warn, leave: leaveStatus(e.leaves, e.leaveDays, today), salary: own.find((m) => m.month === thisMonth)?.salary ?? 0, owed: own.reduce((a, m) => a + m.left, 0) };
    })
    .sort((a, b) => Number(a.left) - Number(b.left));
  const add = <LinkButton href="/company/staff/new"><Plus className="h-4 w-4" aria-hidden />{t("staffNew")}</LinkButton>;
  const none = <span className="text-slate-300">—</span>;

  return (
    <>
      <CompanyHead tab="staff" actions={rows.length > 0 && add} />
      {rows.length === 0 ? (
        <Card><EmptyState icon={Users} title={t("staffEmpty")} hint={t("staffEmptyHint")} action={add} /></Card>
      ) : (
        <Table>
          <thead>
            <tr><Th>{t("name")}</Th><Th>{t("phone")}</Th><Th>{t("leaveTitle")}</Th><Th>{t("documents")}</Th>{admin && <><Th className="text-right">{t("salaryMonthly")}</Th><Th className="text-right">{t("salaryOwed")}</Th></>}</tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <RowLink key={e.id} href={`/company/staff/${e.id}`} className={cx("cursor-pointer transition-colors duration-150 hover:bg-slate-50", e.left && "opacity-60")}>
                <Td>
                  <Link href={`/company/staff/${e.id}`} className="font-semibold text-slate-900 hover:underline">{e.name}</Link>
                  <div className="text-[13px] text-slate-500">{e.left ? t("leftOn", { date: fmtDate(e.leftAt!, locale) }) : e.position}</div>
                </Td>
                <Td className="whitespace-nowrap tabular-nums text-slate-700">{e.phone ?? none}</Td>
                <Td className="whitespace-nowrap text-slate-700">
                  {e.left ? none : e.leave.now ? (
                    <Badge className="bg-sky-50 text-sky-800">{t(`awayUntil.${e.leave.now.kind}`, { date: fmtDayShort(e.leave.now.endDate, locale) })}</Badge>
                  ) : t("leaveLeft", { count: e.leave.left })}
                </Td>
                <Td>
                  {e.warn ? <><span className="text-slate-700">{e.warn.kind === "OTHER" ? e.warn.title : t(`doc.${e.warn.kind}`)}</span><div className="text-[13px]"><Expires date={e.warn.expiresAt} /></div></> : e.documents.length > 0 ? <span className="text-slate-500">{t("docCount", { count: visibleDocuments(e.documents, user.role).length })}</span> : none}
                </Td>
                {admin && (
                  <>
                    <Td className="whitespace-nowrap text-right tabular-nums text-slate-700">{e.salary ? formatMDL(e.salary, { fixed: true }) : none}</Td>
                    <Td className="whitespace-nowrap text-right font-semibold tabular-nums text-slate-900">{e.owed > 0 ? formatMDL(e.owed, { fixed: true }) : none}</Td>
                  </>
                )}
              </RowLink>
            ))}
          </tbody>
        </Table>
      )}
      {accounts.length > 0 && (
        <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500">
          {t("noRecord")}
          {accounts.map((a) => (
            <Link key={a.id} href={`/company/staff/new?user=${a.id}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"><Plus className="h-3.5 w-3.5" aria-hidden />{a.name}</Link>
          ))}
        </p>
      )}
    </>
  );
}
