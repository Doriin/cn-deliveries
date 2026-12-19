import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { parseQuery } from "@/lib/courier";
import { findOwnParcels } from "@/lib/courierDay";
import { SubTop } from "../CourierTop";
import { address, None, tail } from "../parts";

/** What a scan or a search found: one parcel opens by itself, several are listed. */
export default async function FindPage({ searchParams }: { searchParams: Promise<{ q?: string; t?: string }> }) {
  const user = await requireUser(COURIER_APP_ROLES);
  const params = await searchParams;
  const typed = (params.q ?? params.t ?? "").trim();
  const q = parseQuery(typed);
  if (q && "tracking" in q) {
    const s = await db.shipment.findUnique({ where: { trackingNo: q.tracking }, select: { id: true } });
    if (s) redirect(`/courier/s/${s.id}`);
  }
  let found = q && "tail" in q ? await findOwnParcels(user.id, q) : [];
  if (q && !found.length) found = await findOwnParcels(user.id, { text: typed });
  if (found.length === 1) redirect(`/courier/s/${found[0]!.id}`);
  const t = await getTranslations("courier");
  return (
    <>
      <SubTop title={found.length ? t("foundTitle", { count: found.length }) : t("scanTitle")} back="/courier/scan" backLabel={t("back")} />
      {found.length ? (
        <ul className="cr-list">
          {found.map((s) => (
            <li key={s.id}>
              <Link href={`/courier/s/${s.id}`} className="cr-row">
                <div>
                  <b>{address(s.address)}</b>
                  <small>{[s.locality, s.name].filter(Boolean).join(" · ")}</small>
                </div>
                <em data-quiet><span className="cr-no">{tail(s.trackingNo)}</span></em>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <None title={t("notFoundTitle")} hint={t("notFound", { tracking: typed || "—" })}>
          <Link className="cr-btn" data-go href="/courier/scan">{t("scanAgain")}</Link>
        </None>
      )}
    </>
  );
}
