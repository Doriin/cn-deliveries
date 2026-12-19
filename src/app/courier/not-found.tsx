import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SubTop } from "./CourierTop";
import { None } from "./parts";

/** A parcel (or screen) that is not there any more. */
export default async function CourierNotFound() {
  const t = await getTranslations("courier");
  return (
    <>
      <SubTop title={t("navDeliver")} back="/courier" backLabel={t("back")} />
      <None title={t("missingTitle")} hint={t("missingHint")}>
        <Link className="cr-btn" data-go href="/courier">{t("backToDeliveries")}</Link>
      </None>
    </>
  );
}
