import { getTranslations } from "next-intl/server";
import { TabSkeleton } from "../Skeleton";

export default async function PickupsLoading() {
  const t = await getTranslations("courier");
  return <TabSkeleton title={t("navPickups")} />;
}
