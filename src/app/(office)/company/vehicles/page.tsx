import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Plus, Truck } from "lucide-react";
import { RowLink } from "@/app/(office)/shipments/RowLink";
import { CompanyHead } from "@/components/company/CompanyHead";
import { Expires } from "@/components/company/Expires";
import { Card, EmptyState, LinkButton, Table, Td, Th, cx } from "@/components/ui";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { currentDocuments, formatLiters } from "@/lib/company";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";

/** The company's vehicles, with the dates the office has to keep an eye on. */
export default async function VehiclesPage() {
  await requireUser(OFFICE_ROLES);
  const [t, locale] = await Promise.all([getTranslations("company"), getLocale()]);
  const vehicles = await db.vehicle.findMany({
    orderBy: [{ active: "desc" }, { plate: "asc" }],
    include: {
      driver: { select: { name: true } },
      documents: true,
      services: { orderBy: [{ doneAt: "desc" }, { createdAt: "desc" }] },
      refuels: { orderBy: { filledAt: "desc" }, take: 1 },
    },
  });
  const add = <LinkButton href="/company/vehicles/new"><Plus className="h-4 w-4" aria-hidden />{t("vehicleNew")}</LinkButton>;
  const none = <span className="text-slate-300">—</span>;
  return (
    <>
      <CompanyHead tab="vehicles" actions={vehicles.length > 0 && add} />
      {vehicles.length === 0 ? (
        <Card><EmptyState icon={Truck} title={t("vehiclesEmpty")} hint={t("vehiclesEmptyHint")} action={add} /></Card>
      ) : (
        <Table>
          <thead>
            <tr><Th>{t("vehicle")}</Th><Th>{t("driver")}</Th><Th>{t("inspectionUntil")}</Th><Th>{t("insuranceUntil")}</Th><Th>{t("oilChange")}</Th><Th>{t("lastRefuel")}</Th></tr>
          </thead>
          <tbody>
            {vehicles.map((v) => {
              const inspection = v.services.find((s) => s.kind === "INSPECTION");
              const oil = v.services.find((s) => s.kind === "OIL_CHANGE");
              const insurance = currentDocuments(v.documents).find((d) => d.kind === "INSURANCE");
              const refuel = v.refuels[0];
              return (
                <RowLink key={v.id} href={`/company/vehicles/${v.id}`} className={cx("cursor-pointer transition-colors duration-150 hover:bg-slate-50", !v.active && "opacity-60")}>
                  <Td>
                    <Link href={`/company/vehicles/${v.id}`} className="whitespace-nowrap font-semibold text-slate-900 hover:underline">{v.plate}</Link>
                    <div className="text-[13px] text-slate-500">{v.active ? [v.name, v.year].filter(Boolean).join(", ") : t("notUsed")}</div>
                  </Td>
                  <Td className="text-slate-700">{v.driver?.name ?? none}</Td>
                  <Td><Expires short date={inspection?.validUntil} /></Td>
                  <Td><Expires short date={insurance?.expiresAt} /></Td>
                  <Td className="whitespace-nowrap text-slate-700">{oil ? fmtDate(oil.doneAt, locale) : none}</Td>
                  <Td className="whitespace-nowrap text-slate-700">{refuel ? <>{fmtDate(refuel.filledAt, locale)}<span className="text-slate-500"> · {formatLiters(refuel.milliliters, locale)}</span></> : none}</Td>
                </RowLink>
              );
            })}
          </tbody>
        </Table>
      )}
    </>
  );
}
