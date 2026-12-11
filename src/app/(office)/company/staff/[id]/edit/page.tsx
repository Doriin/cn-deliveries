import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { deleteEmployee } from "@/app/actions/company";
import { DeleteRecord } from "@/components/company/DeleteRecord";
import { BackLink } from "@/components/company/CompanyHead";
import { EmployeeForm } from "@/components/company/EmployeeForm";
import { PageHeader } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(OFFICE_ROLES);
  const t = await getTranslations("company");
  const employee = await db.employee.findUnique({ where: { id: (await params).id }, include: { _count: { select: { documents: true, leaves: true, salaryRates: true, salaryEntries: true } } } });
  if (!employee) notFound();
  const empty = Object.values(employee._count).every((n) => n === 0);
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href={`/company/staff/${employee.id}`}>{employee.name}</BackLink>
      <PageHeader title={t("edit")} />
      <EmployeeForm employee={employee} />
      {user.role === "ADMIN" && empty && <DeleteRecord action={deleteEmployee} id={employee.id} label={t("recordDelete")} message={t("recordDeleteConfirm", { name: employee.name })} />}
    </div>
  );
}
