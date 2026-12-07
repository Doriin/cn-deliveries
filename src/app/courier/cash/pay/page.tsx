import { getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { cashHeld } from "@/lib/cash";
import { loadAccounts } from "@/lib/clientAccounts";
import { CourierTop } from "../../CourierTop";
import { PayClients } from "./PayClients";

/** A courier gives clients the money collected for them: pick the client, type the amount. */
export default async function PayPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const t = await getTranslations("courier");
  const [accounts, held] = await Promise.all([loadAccounts(), cashHeld(user.id)]);
  return (
    <div className="cr-page">
      <CourierTop title={t("payTitle")} back="/courier/cash" backLabel={t("back")} />
      <PayClients
        cash={held.get(user.id)?.amount ?? 0}
        clients={accounts.filter((a) => a.balance > 0).map((a) => ({ id: a.client.id, name: a.client.name, address: a.client.address, balance: a.balance }))}
      />
    </div>
  );
}
