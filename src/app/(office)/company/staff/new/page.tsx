import { getTranslations } from "next-intl/server";
import { BackLink } from "@/components/company/CompanyHead";
import { EmployeeForm } from "@/components/company/EmployeeForm";
import { PageHeader } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";

export default async function NewEmployeePage({ searchParams }: { searchParams: Promise<{ user?: string }> }) {
  await requireUser(OFFICE_ROLES);
  const t = await getTranslations("company");
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href="/company/staff">{t("staffBack")}</BackLink>
      <PageHeader title={t("staffNew")} />
      <EmployeeForm from={(await searchParams).user} />
    </div>
  );
}
