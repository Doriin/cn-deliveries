import { getTranslations } from "next-intl/server";
import { SubSkeleton } from "../../Skeleton";

export default async function PayLoading() {
  const t = await getTranslations("courier");
  return <SubSkeleton title={t("payTitle")} backLabel={t("back")} kind="list" />;
}
