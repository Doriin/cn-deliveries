import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { deleteVehicle } from "@/app/actions/company";
import { BackLink } from "@/components/company/CompanyHead";
import { DeleteRecord } from "@/components/company/DeleteRecord";
import { VehicleForm } from "@/components/company/VehicleForm";
import { PageHeader } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { db } from "@/lib/db";

export default async function EditVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(OFFICE_ROLES);
  const t = await getTranslations("company");
  const vehicle = await db.vehicle.findUnique({ where: { id: (await params).id }, include: { _count: { select: { documents: true, services: true, refuels: true } }, driver: { select: { id: true, name: true } } } });
  if (!vehicle) notFound();
  const empty = Object.values(vehicle._count).every((n) => n === 0);
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href={`/company/vehicles/${vehicle.id}`}>{vehicle.plate}</BackLink>
      <PageHeader title={t("edit")} />
      <VehicleForm vehicle={vehicle} />
      {user.role === "ADMIN" && empty && <DeleteRecord action={deleteVehicle} id={vehicle.id} label={t("recordDelete")} message={t("recordDeleteConfirm", { name: vehicle.plate })} />}
    </div>
  );
}
