import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { ServiceKind, VehicleService } from "@prisma/client";
import { Pencil } from "lucide-react";
import { deleteService } from "@/app/actions/company";
import { AddSection } from "@/components/company/AddSection";
import { BackLink } from "@/components/company/CompanyHead";
import { Documents } from "@/components/company/Documents";
import { Expires } from "@/components/company/Expires";
import { Refuels } from "@/components/company/Refuels";
import { DeleteRow } from "@/components/company/Salary";
import { ServiceForm } from "@/components/company/ServiceForm";
import { Badge, LinkButton, PageHeader } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { VEHICLE_DOCUMENTS } from "@/lib/company";
import { staffAccounts } from "@/lib/companyData";
import { fmtDate, todayMD } from "@/lib/dates";
import { db } from "@/lib/db";

const KINDS: ServiceKind[] = ["INSPECTION", "OIL_CHANGE"];
const REFUELS_SHOWN = 30;

/** One vehicle: inspection and oil, refuels with their receipts, documents. */
export default async function VehiclePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ all?: string }> }) {
  const user = await requireUser(OFFICE_ROLES);
  const { id } = await params;
  const { all } = await searchParams;
  const [t, locale] = await Promise.all([getTranslations("company"), getLocale()]);
  const [vehicle, drivers] = await Promise.all([
    db.vehicle.findUnique({
      where: { id },
      include: {
        driver: { select: { name: true } },
        documents: { orderBy: { createdAt: "desc" } },
        services: { orderBy: [{ doneAt: "desc" }, { createdAt: "desc" }] },
        refuels: { orderBy: { filledAt: "desc" }, include: { driver: { select: { id: true, name: true } } }, ...(all ? {} : { take: REFUELS_SHOWN + 1 }) },
      },
    }),
    staffAccounts(),
  ]);
  if (!vehicle) notFound();
  const hasMore = !all && vehicle.refuels.length > REFUELS_SHOWN;

  const row = (s: VehicleService) => [fmtDate(s.doneAt, locale), s.odometerKm !== null && t("atKm", { km: s.odometerKm.toLocaleString("ro-MD") }), s.note].filter(Boolean).join(" · ");
  return (
    <div className="mx-auto max-w-4xl">
      <BackLink href="/company/vehicles">{t("vehiclesBack")}</BackLink>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{vehicle.plate}{!vehicle.active && <Badge className="bg-slate-100 text-slate-600">{t("notUsed")}</Badge>}</span>}
        subtitle={[vehicle.name, vehicle.year, vehicle.driver && t("drivenBy", { name: vehicle.driver.name }), vehicle.vin && `VIN ${vehicle.vin}`].filter(Boolean).join(" · ")}
        actions={<LinkButton variant="secondary" href={`/company/vehicles/${id}/edit`}><Pencil className="h-4 w-4" aria-hidden />{t("edit")}</LinkButton>}
      />
      {vehicle.notes && <p className="-mt-2 mb-5 max-w-prose whitespace-pre-line text-sm text-slate-600">{vehicle.notes}</p>}
      <div className="space-y-5">
        <AddSection title={t("maintenance")} add={t("serviceAdd")} cancel={t("cancel")} form={<ServiceForm vehicleId={id} today={todayMD()} />}>
          <ul className="divide-y divide-slate-100">
            {KINDS.map((kind) => {
              const [last, ...older] = vehicle.services.filter((s) => s.kind === kind);
              return (
                <li key={kind} className="px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-4 sm:flex-nowrap">
                    <span className="w-full sm:w-40 sm:shrink-0 font-medium text-slate-900">{t(`service.${kind}`)}</span>
                    {last ? (
                      <>
                        <div className="min-w-0 flex-1">
                          {kind === "INSPECTION" ? <><Expires date={last.validUntil} className="!text-sm" /><div className="text-[13px] text-slate-500">{t("doneOn", { date: row(last) })}</div></> : <span className="tabular-nums text-slate-700">{row(last)}</span>}
                        </div>
                        <DeleteRow action={deleteService} id={last.id} label={t("delete")} message={t("serviceDeleteConfirm")} />
                      </>
                    ) : <span className="text-slate-500">{t("serviceNone")}</span>}
                  </div>
                  {older.length > 0 && (
                    <details className="mt-1 sm:pl-44">
                      <summary className="inline-flex cursor-pointer list-none text-[13px] font-medium text-brand-700 hover:underline [&::-webkit-details-marker]:hidden">{t("serviceOlder", { count: older.length })}</summary>
                      <ul className="mt-1">
                        {older.map((s) => (
                          <li key={s.id} className="flex items-center gap-4">
                            <span className="flex-1 tabular-nums text-slate-600">{row(s)}</span>
                            <DeleteRow action={deleteService} id={s.id} label={t("delete")} message={t("serviceDeleteConfirm")} />
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </AddSection>
        <Refuels vehicleId={id} driverId={vehicle.driverId} rows={vehicle.refuels.slice(0, all ? undefined : REFUELS_SHOWN)} drivers={drivers} more={hasMore ? `/company/vehicles/${id}?all=1` : null} />
        <Documents owner={{ vehicleId: id }} docs={vehicle.documents} kinds={VEHICLE_DOCUMENTS} admin={user.role === "ADMIN"} />
      </div>
    </div>
  );
}
