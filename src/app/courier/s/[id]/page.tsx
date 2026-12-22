import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { codAtDoor, courierNextStatuses, courierPrimaryStatus, courierSection, courierTab, TAB_PATH } from "@/lib/courier";
import { stopKey } from "@/lib/courierDay";
import { FINAL_STATUSES, wasPickedUp } from "@/lib/status";
import { loadChecking } from "@/lib/lateSteps";
import { formatKg, formatMDL } from "@/lib/money";
import { recipientFields } from "@/lib/recipientChange";
import { lastReceiver } from "@/lib/clientVisit";
import { fmtDate, todayMD } from "@/lib/dates";
import { ForgetDraft } from "@/components/courier/useParcelDraft";
import { SubTop } from "../../CourierTop";
import { CallOffice } from "../../Office";
import { address, Facts, Place } from "../../parts";
import { Claim } from "./Claim";
import { ParcelStep } from "./ParcelStep";

/** One parcel: where to, what to collect, and the one step that comes next. */
export default async function ParcelPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(COURIER_APP_ROLES);
  const { id } = await params;
  const rendered = Date.now();
  const [t, ts, tr, locale, checks, s] = await Promise.all([
    getTranslations("courier"), getTranslations("status"), getTranslations("reason"), getLocale(), loadChecking(user.id),
    db.shipment.findUnique({
      where: { id },
      include: {
        client: true,
        courier: { select: { name: true } },
        codPayments: { select: { amount: true } },
        events: { where: { undoneAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, note: true, toStatus: true, undoneAt: true } },
        changes: { where: { kind: "RECIPIENT" }, select: { data: true } },
      },
    }),
  ]);
  if (!s) notFound();
  const mine = s.courierId === user.id;
  const checking = checks.find((c) => c.id === s.id) ?? null;
  const closed = FINAL_STATUSES.includes(s.status);
  const delivering = courierSection(s.status) === "deliver";
  const pickedUp = wasPickedUp(s.events);
  const pickups = courierTab(s.status) === "pickups";
  // A parcel blocked before pickup is still at its sender, though the list keeps it with the blocked ones.
  const atSender = pickups || (s.status === "ON_HOLD" && !pickedUp);
  const cod = codAtDoor(s.status, s.codAmount, s.codPayments.reduce((a, p) => a + p.amount, 0));
  const senderAddress = s.senderAddress ?? s.client.address;
  const primary = courierPrimaryStatus(s.status, pickedUp);
  const note = s.events[0]?.note;
  const step = s.events[0]?.id ?? "";
  const title =
    s.status === "OUT_FOR_DELIVERY" ? t("delivery")
    : s.status === "FAILED_ATTEMPT" ? t("retryTitle")
    : pickups ? t(s.status === "RETURNING" ? "toGiveBack" : "toPickUp")
    : ts(s.status);
  const back = closed ? TAB_PATH.deliver : pickups && mine ? `${TAB_PATH.pickups}/${stopKey(s.clientId, senderAddress)}` : TAB_PATH[courierTab(s.status)];
  const destination = [s.recipientLocality, address(s.recipientAddress)].filter(Boolean).join(", ");
  // The courier's own words say more than "Other".
  const reason = s.statusReason && (s.statusReason === "OTHER" && note ? note : [tr(s.statusReason), note].filter(Boolean).join(": "));

  // Someone else's parcel shows only what tells it apart (sender, place, number): the recipient's name, phone, address
  // and the money appear once the courier takes it. Tracking numbers follow each other, so this page must not list strangers.
  if (!mine) {
    return (
      <>
        <SubTop title={title} back={back} backLabel={t("back")} />
        <Place title={s.client.name} lines={[atSender ? null : s.recipientLocality]} phone={null} map={null} />
        <Facts
          rows={[
            atSender && { label: t("goesTo"), value: s.recipientLocality },
            { label: t("parcel"), value: [s.pieces > 1 && t("pieces", { count: s.pieces }), s.weightGrams > 0 && formatKg(s.weightGrams)].filter(Boolean).join(", ") },
            { label: t("number"), value: s.trackingNo },
          ]}
        />
        <ParcelStep id={s.id} rendered={rendered} checking={checking} actions={null}>
          {closed ? (
            <div className="cr-closed">
              <p>{t("parcelClosed")}</p>
              <CallOffice label={t("callOffice")} />
            </div>
          ) : (
            <>
              <Claim id={s.id} from={s.courierId} fromName={s.courier?.name ?? null} canPickUp={!s.courierId && (s.status === "NEW" || s.status === "CONFIRMED")} />
              <p className="cr-hint" style={{ marginTop: 14 }}>{t("othersParcel")}</p>
            </>
          )}
        </ParcelStep>
      </>
    );
  }

  return (
    <>
      <SubTop title={title} back={back} backLabel={t("back")} />
      {atSender ? (
        <Place title={s.senderName ?? s.client.name} lines={[senderAddress && address(senderAddress)]} phone={s.senderPhone ?? s.client.phone} map={senderAddress ? [senderAddress] : null} />
      ) : (
        <Place title={address(s.recipientAddress)} lines={[s.recipientLocality, s.recipientName]} phone={s.recipientPhone} map={[s.recipientAddress, s.recipientLocality]} />
      )}
      <Facts
        rows={[
          delivering && { label: t("due"), value: cod > 0 ? formatMDL(cod) : t("nothingDue"), sum: cod > 0 },
          !!reason && { label: t(s.status === "FAILED_ATTEMPT" ? "lastTime" : "reason"), value: <span className="cr-bad">{reason}</span>, wide: reason.length > 24 },
          atSender && { label: t("recipient"), value: s.recipientName },
          atSender && { label: t("goesTo"), value: destination },
          !atSender && !!s.backupPhone && { label: t("backupPhone"), value: <a href={`tel:${s.backupPhone.replace(/[^\d+]/g, "")}`}>{s.backupPhone}</a> },
          !atSender && { label: t("fromRecipient"), value: s.recipientNote, wide: true },
          !atSender && !closed && recipientFields(s.changes).includes("recipientAddress") && { label: t("newAddress"), value: t("newAddressHint"), wide: true },
          { label: t("officeNote"), value: s.notes, wide: true },
          { label: t("parcel"), value: [s.pieces > 1 && t("pieces", { count: s.pieces }), s.weightGrams > 0 && formatKg(s.weightGrams), s.contents].filter(Boolean).join(", "), wide: !!s.contents },
          !atSender && { label: t("from"), value: s.client.name },
          !!s.desiredDate && s.desiredDate.toISOString().slice(0, 10) > todayMD() && { label: t("date"), value: fmtDate(s.desiredDate, locale) },
          { label: t("number"), value: s.trackingNo },
        ]}
      />
      <ParcelStep
        id={s.id}
        rendered={rendered}
        checking={checking}
        actions={primary && {
          id: s.id,
          step,
          user: user.id,
          status: s.status,
          primary,
          others: courierNextStatuses(s.status, pickedUp).filter((x) => x !== primary),
          cod,
          receiver: delivering ? s.recipientName : (await lastReceiver(s.clientId)) ?? "",
          address: address(s.recipientAddress),
          home: back,
        }}
      >
        <div className="cr-closed">
          <ForgetDraft parcel={s.id} />
          <p>{t("parcelClosed")}</p>
          <CallOffice label={t("callOffice")} />
        </div>
      </ParcelStep>
    </>
  );
}
