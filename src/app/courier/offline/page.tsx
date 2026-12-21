import { getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { CallOffice } from "../Office";
import { SubTop } from "../CourierTop";
import { None } from "../parts";

/** Kept on the phone and shown, without signal, in place of a screen it does not have (public/courier-sw.js). */
export default async function OfflinePage() {
  await requireUser(COURIER_APP_ROLES);
  const t = await getTranslations("courier");
  return (
    <>
      <SubTop title={t("noSignal")} back="/courier" backLabel={t("backToDeliveries")} />
      <None title={t("notKeptTitle")} hint={t("notKeptHint")}>
        <div className="cr-stack">
          <a href="/courier" className="cr-btn" data-go>{t("backToDeliveries")}</a>
          <CallOffice label={t("callOffice")} />
        </div>
      </None>
    </>
  );
}
