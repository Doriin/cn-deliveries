import { getTranslations } from "next-intl/server";
import { SubSkeleton } from "../../Skeleton";

export default async function ParcelLoading() {
  const t = await getTranslations("courier");
  return <SubSkeleton title={t("parcel")} backLabel={t("back")} kind="parcel" />;
}
