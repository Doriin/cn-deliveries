import Link from "next/link";
import { Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import type { CourierStop } from "@/lib/courierDay";
import { formatMDL } from "@/lib/money";
import { getDay } from "./day";
import { HomeRefresh } from "./HomeRefresh";
import { TabTop } from "./CourierTop";
import { address, Group, None } from "./parts";

/** Deliveries: the addresses in the order the courier goes through them, then the ones to try again. */
export default async function DeliverPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const [t, tr, day] = await Promise.all([getTranslations("courier"), getTranslations("reason"), getDay(user.id)]);
  const all = [...day.deliver.flatMap((g) => g.stops), ...day.retry];
  const total = all.length + day.delivered.length;
  const cod = all.reduce((a, s) => a + s.codAtDoor, 0);

  const row = (s: CourierStop) => {
    const retry = s.status === "FAILED_ATTEMPT";
    // The courier's own words say more than "Other".
    const why = retry && (s.reason === "OTHER" && s.note ? s.note : s.reason ? tr(s.reason) : t("retryTitle"));
    return (
      <li key={s.id} className="cr-duo">
        <Link href={`/courier/s/${s.id}`} className="cr-row">
          <div>
            <b>{address(s.recipientAddress)}</b>
            <small>
              {[retry && s.recipientLocality, s.recipientName, s.pieces > 1 && t("piecesShort", { count: s.pieces })].filter(Boolean).join(" · ")}
              {why && <> · <span className="cr-bad">{why}</span></>}
            </small>
          </div>
          {s.codAtDoor > 0 && <em>{formatMDL(s.codAtDoor)}</em>}
        </Link>
        {s.phone && <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="cr-dial" aria-label={t("callName", { name: s.recipientName })}><Phone aria-hidden /></a>}
      </li>
    );
  };
  const after = day.pickups.length ? "doneGoClients" : day.load.length ? "doneGoDepot" : day.cashHeld > 0 ? "doneGoCash" : null;

  return (
    <>
      <HomeRefresh />
      <TabTop title={t("navDeliver")} done={total ? day.delivered.length / total : 0} sub={all.length ? [day.delivered.length ? t("dayProgress", { done: day.delivered.length, total }) : t("addresses", { count: all.length }), cod > 0 && t("toCollect", { amount: formatMDL(cod) })].filter(Boolean).join(", ") : t("nothingToDeliver")} />
      {day.deliver.map((g, i) => (
        <Group key={i} title={g.locality ?? t("noPlace")} count={g.stops.length}>{g.stops.map(row)}</Group>
      ))}
      {day.retry.length > 0 && <Group title={t("retryTitle")} count={day.retry.length}>{day.retry.map(row)}</Group>}
      {all.length === 0 &&
        (day.delivered.length || after ? <None title={t(day.delivered.length ? "doneTitle" : "nothingToDeliver")} hint={after && t(after)} /> : <None title={t("emptyTitle")} hint={t("emptyHint")} />)}
      {day.delivered.length > 0 && (
        <details className="cr-fold">
          <summary className="cr-gh">{t("deliveredToday")}<span>{day.delivered.length}</span></summary>
          <ul className="cr-list">
            {day.delivered.map((s) => (
              <li key={s.id}>
                <Link href={`/courier/s/${s.id}`} className="cr-row">
                  <div>
                    <b>{address(s.address)}</b>
                    <small>{s.name}</small>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
