import { getLocale, getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { formatLiters } from "@/lib/company";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";
import { TabTop } from "../CourierTop";
import { Group, None } from "../parts";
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
    <>
      <TabTop title={t("navFuel")} sub={t("fuelSub")} />
      {vehicles.length === 0 ? (
        <None title={t("fuelNoVehicles")} hint={t("fuelNoVehiclesHint")} />
      ) : (
        <RefuelForm vehicles={vehicles.map(({ id, plate, name }) => ({ id, plate, name }))} usual={usual?.id ?? null} />
      )}
      {refuels.length > 0 && (
        <Group title={t("fuelRecent")}>
          {refuels.map((r) => (
            <li key={r.id} className="cr-row">
              <div>
                <b>{formatLiters(r.milliliters, locale)}</b>
                <small>{fmtDate(r.filledAt, locale)}, {r.vehicle.plate}</small>
              </div>
              <em>{formatMDL(r.amount)}</em>
            </li>
          ))}
        </Group>
      )}
    </>
  );
}
