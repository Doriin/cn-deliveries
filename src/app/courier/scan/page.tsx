import { getTranslations } from "next-intl/server";
import { SubTop } from "../CourierTop";
import { Scanner } from "./Scanner";

export default async function ScanPage() {
  const t = await getTranslations("courier");
  return (
    <>
      <SubTop title={t("scanTitle")} back="/courier" backLabel={t("back")} />
      <Scanner />
    </>
  );
}
