import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { formatMDL } from "@/lib/money";
import { getDay } from "../day";
import { HomeRefresh } from "../HomeRefresh";
import { TabTop } from "../CourierTop";
import { address, morePieces, None } from "../parts";

/** The clients to visit, in route order: parcels to pick up, returns to give back, cash to leave. */
export default async function PickupsPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const [t, day] = await Promise.all([getTranslations("courier"), getDay(user.id)]);
  const all = day.pickups.flatMap((c) => c.pickUp);
  const returns = day.pickups.reduce((a, c) => a + c.giveBack.length, 0);
  const pieces = morePieces(all);
  // Never more than the cash in the courier's hands: the rest is paid by the office.
  const leaveText = (owed: number) =>
    day.cashHeld <= 0 ? t("owedTag", { amount: formatMDL(owed) }) : t(owed > day.cashHeld ? "leaveUpTo" : "leaveTag", { amount: formatMDL(Math.min(owed, day.cashHeld)) });

  return (
    <>
      <HomeRefresh />
      <TabTop
        title={t("navPickups")}
        sub={
          all.length ? [t("parcelsFrom", { parcels: all.length, clients: day.pickups.filter((c) => c.pickUp.length).length }), pieces && t("piecesShort", { count: pieces })].filter(Boolean).join(" · ")
          : returns ? t("returnsLeft", { count: returns })
          : t("nothingToPickUp")
        }
      />
      {day.pickups.length === 0 ? (
        <None title={t("nothingToPickUp")} hint={t(day.unload.length ? "pickedGoDepot" : "pickupsHint")} />
      ) : (
        <ul className="cr-list">
          {day.pickups.map((c) => (
            <li key={c.key}>
              <Link href={`/courier/pickups/${c.key}`} className="cr-row">
                <div>
                  <b>{c.client}</b>
                  {c.address && <small>{address(c.address)}</small>}
                  {c.toLeave > 0 && <small className="cr-money">{leaveText(c.toLeave)}</small>}
                </div>
                <em data-quiet>
                  {c.pickUp.length > 0 && <span>{t("parcels", { count: c.pickUp.length })}</span>}
                  {morePieces(c.pickUp) > 0 && <span>{t("piecesShort", { count: morePieces(c.pickUp) })}</span>}
                  {c.giveBack.length > 0 && <span>{t("returns", { count: c.giveBack.length })}</span>}
                </em>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
