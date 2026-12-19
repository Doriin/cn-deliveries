import { getTranslations } from "next-intl/server";
import { TabSkeleton } from "./Skeleton";

export default async function DeliverLoading() {
  const t = await getTranslations("courier");
  return <TabSkeleton title={t("navDeliver")} />;
}
