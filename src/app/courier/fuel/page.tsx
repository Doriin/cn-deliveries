import { getLocale, getTranslations } from "next-intl/server";
import { Fuel } from "lucide-react";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { formatLiters } from "@/lib/company";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";
import { EmptyState } from "@/components/ui";
import { CourierTop } from "../CourierTop";
import { RefuelForm } from "./RefuelForm";

/** A driver filled up: the receipt's photo, the liters and the amount. */
export default async function FuelPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const [t, locale] = await Promise.all([getTranslations("courier"), getLocale()]);
  const [vehicles, refuels] = await Promise.all([
    db.vehicle.findMany({ where: { active: true }, orderBy: { plate: "asc" }, select: { id: true, plate: true, name: true, driverId: true } }),
    db.refuel.findMany({ where: { driverId: user.id }, orderBy: { filledAt: "desc" }, take: 5, include: { vehicle: { select: { plate: true } } } }),
  ]);
  // The car they filled last, or the one the office gave them.
  const usual = vehicles.find((v) => v.id === refuels[0]?.vehicleId) ?? vehicles.find((v) => v.driverId === user.id) ?? (vehicles.length === 1 ? vehicles[0] : undefined);
  return (
    <div className="cr-page">
      <CourierTop title={t("navFuel")} />
      {vehicles.length === 0 ? (
        <EmptyState icon={Fuel} title={t("fuelNoVehicles")} hint={t("fuelNoVehiclesHint")} />
      ) : (
        <section className="cr-block">
          <RefuelForm vehicles={vehicles.map(({ id, plate, name }) => ({ id, plate, name }))} usual={usual?.id ?? null} />
        </section>
      )}
      {refuels.length > 0 && (
        <section className="cr-sec">
          <h2 className="cr-sec-title">{t("fuelRecent")}</h2>
          <ul className="cr-rows">
            {refuels.map((r) => (
              <li key={r.id} className="cr-li">
                <div>
                  <b>{formatLiters(r.milliliters, locale)} · {r.vehicle.plate}</b>
                  <span>{fmtDate(r.filledAt, locale)}</span>
                </div>
                <em>{formatMDL(r.amount)}</em>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
