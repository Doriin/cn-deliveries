import { getTranslations } from "next-intl/server";
import { BackLink } from "@/components/company/CompanyHead";
import { VehicleForm } from "@/components/company/VehicleForm";
import { PageHeader } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";

export default async function NewVehiclePage() {
  await requireUser(OFFICE_ROLES);
  const t = await getTranslations("company");
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href="/company/vehicles">{t("vehiclesBack")}</BackLink>
      <PageHeader title={t("vehicleNew")} />
      <VehicleForm />
    </div>
  );
}
