import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import type { CourierStop } from "@/lib/courierDay";
import { formatKg } from "@/lib/money";
import { lastReceiver } from "@/lib/clientVisit";
import { LeaveCash } from "@/components/courier/LeaveCash";
import { getDay } from "../../day";
import { BatchButton } from "../../BatchButton";
import { SubTop } from "../../CourierTop";
import { address, Group, morePieces, None, Place, tail } from "../../parts";

/** At a client: everything is picked up and given back at once, with their signature for what they get back; a parcel that stays behind is opened by itself. */
export default async function ClientStopPage({ params }: { params: Promise<{ key: string }> }) {
  const user = await requireUser(COURIER_APP_ROLES);
  const [{ key }, t, day] = await Promise.all([params, getTranslations("courier"), getDay(user.id)]);
  const stop = day.pickups.find((c) => c.key === key);
  // Nothing left here (all picked up meanwhile): the list of clients is one tap away.
  if (!stop) {
    return (
      <>
        <SubTop title={t("navPickups")} back="/courier/pickups" backLabel={t("back")} />
        <None title={t("stopDone")} hint={t("stopDoneHint")}>
          <Link className="cr-btn" data-go href="/courier/pickups">{t("toPickups")}</Link>
        </None>
      </>
    );
  }
  const { pickUp, giveBack } = stop;
  const receiver = (await lastReceiver(stop.clientId)) ?? "";
  const pieces = (list: CourierStop[]) => (morePieces(list) ? ` · ${t("piecesShort", { count: morePieces(list) })}` : "");

  const row = (s: CourierStop) => (
    <li key={s.id}>
      <Link href={`/courier/s/${s.id}`} className="cr-row">
        <div>
          <b>{s.recipientName}</b>
          <small>{[s.recipientLocality ?? address(s.recipientAddress), s.pieces > 1 && t("piecesShort", { count: s.pieces })].filter(Boolean).join(" · ")}</small>
        </div>
        <em data-quiet>
          <span className="cr-no">{tail(s.trackingNo)}</span>
          {s.weightGrams > 0 && <span>{formatKg(s.weightGrams)}</span>}
        </em>
      </Link>
    </li>
  );

  return (
    <>
      <SubTop title={t(pickUp.length ? "visitPickUp" : "visitReturn")} back="/courier/pickups" backLabel={t("back")} />
      <Place title={stop.client} lines={[stop.address && address(stop.address)]} phone={stop.phone} map={stop.address ? [stop.address] : null} />
      <LeaveCash client={{ id: stop.clientId, name: stop.client, balance: stop.toLeave, receiver }} cash={day.cashHeld} />
      {pickUp.length > 0 && <Group title={t("toPickUp")} count={`${pickUp.length}${pieces(pickUp)}`}>{pickUp.map(row)}</Group>}
      {giveBack.length > 0 && <Group title={t("toGiveBack")} count={`${giveBack.length}${pieces(giveBack)}`}>{giveBack.map(row)}</Group>}
      <div className="cr-bar">
        <BatchButton batch="visit" ids={[...pickUp, ...giveBack].map((s) => s.id)} done={t("visitDone", { client: stop.client })} then="/courier/pickups" sign={giveBack.length ? { title: t("signReturn", { count: giveBack.length }), name: receiver } : undefined}>
          {(pickUp.length && giveBack.length
            ? t("pickedAndReturned", { parcels: pickUp.length, returns: giveBack.length })
            : pickUp.length ? t("picked", { count: pickUp.length }) : t("returned", { count: giveBack.length })) + pieces(pickUp)}
        </BatchButton>
      </div>
    </>
  );
}
