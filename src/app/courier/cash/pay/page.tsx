import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { cashHeld } from "@/lib/cash";
import { loadAccounts } from "@/lib/clientAccounts";
import { getDay } from "../../day";
import { SubTop } from "../../CourierTop";
import { PayClients } from "./PayClients";

/** How far back a delivery makes a client one of the courier's own. */
const RECENT_DAYS = 30;

/**
 * A courier gives clients the money collected for them: pick the client, type the amount. Only the clients this courier
 * delivered for lately, or visits today, are listed: the others' balances are not theirs to see.
 */
export default async function PayPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const since = new Date(Date.now() - RECENT_DAYS * 864e5);
  const [t, held, recent, day] = await Promise.all([
    getTranslations("courier"),
    cashHeld(user.id),
    db.shipment.findMany({ where: { courierId: user.id, deliveredAt: { gte: since } }, distinct: ["clientId"], select: { clientId: true } }),
    getDay(user.id),
  ]);
  const ids = [...new Set([...recent.map((s) => s.clientId), ...day.pickups.map((c) => c.clientId)])];
  const accounts = ids.length ? await loadAccounts({ id: { in: ids } }) : [];
  return (
    <>
      <SubTop title={t("payTitle")} back="/courier/cash" backLabel={t("back")} />
      <PayClients
        cash={held.get(user.id)?.amount ?? 0}
        clients={accounts.filter((a) => a.balance > 0).map((a) => ({ id: a.client.id, name: a.client.name, address: a.client.address, balance: a.balance }))}
      />
    </>
  );
}
