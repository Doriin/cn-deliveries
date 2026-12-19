import { getTranslations } from "next-intl/server";
import { TabSkeleton } from "../Skeleton";

export default async function FuelLoading() {
  const t = await getTranslations("courier");
  return <TabSkeleton title={t("navFuel")} />;
}
