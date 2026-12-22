import { getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import type { CourierStop } from "@/lib/courierDay";
import { getDay } from "./day";
import { DeliverList, type DeliverRow } from "./DeliverList";
import { HomeRefresh } from "./HomeRefresh";
import { address } from "./parts";

/** Deliveries: the addresses in the order the courier goes through them, then the ones to try again. */
export default async function DeliverPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const [t, tr, day] = await Promise.all([getTranslations("courier"), getTranslations("reason"), getDay(user.id)]);
  const row = (s: CourierStop): DeliverRow => ({
    id: s.id,
    address: address(s.recipientAddress),
    cod: s.codAtDoor,
    name: s.recipientName,
    place: s.recipientLocality,
    pieces: s.pieces > 1 ? t("piecesShort", { count: s.pieces }) : null,
    phone: s.phone,
    note: s.recipientNote,
    // The courier's own words say more than "Other".
    why: s.status !== "FAILED_ATTEMPT" ? null : s.reason === "OTHER" && s.note ? s.note : s.reason ? tr(s.reason) : t("retryTitle"),
  });
  return (
    <>
      <HomeRefresh />
      <DeliverList
        rendered={day.rendered}
        day={{
          deliver: day.deliver.map((g) => ({ locality: g.locality, stops: g.stops.map(row) })),
          retry: day.retry.map(row),
          delivered: day.delivered.map((s) => ({ id: s.id, address: address(s.address), name: s.name })),
          checking: day.checking.map((c) => ({ ...c, address: address(c.address) })),
          cashHeld: day.cashHeld,
        }}
        next={day.pickups.length ? "doneGoClients" : day.load.length ? "doneGoDepot" : null}
      />
    </>
  );
}
