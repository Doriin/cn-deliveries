import { getLocale, getTranslations } from "next-intl/server";
import { Banknote, CalendarClock, ClipboardCheck, LockKeyhole, PackageCheck, PackageX, PauseCircle, Phone, PhoneMissed, Truck, Undo2, Warehouse, XCircle, type LucideIcon } from "lucide-react";
import type { ShipmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { calendarDate, fmtDateTime, fmtDayShort, todayMD } from "@/lib/dates";
import { lateness } from "@/lib/late";
import { formatMDL } from "@/lib/money";
import { FINAL_STATUSES, STATUS_DOT, wasPickedUp } from "@/lib/status";
import { PUBLIC_STEPS, publicStep } from "@/lib/tracking-public";
import { MAX_RECIPIENT_CHANGES, recipientDays, recipientFields, recipientMay } from "@/lib/recipientChange";
import { sameKey } from "@/lib/trackLink";
import { RouteLine, type RouteStop } from "@/components/RouteLine";
import { EmptyState, Tracking, cx } from "@/components/ui";
import { ChangeDelivery } from "../ChangeDelivery";
import { TrackForm } from "../TrackForm";
import { TrackUnlock } from "../TrackUnlock";
import { parseTracking } from "../trackingQuery";

const ICON: Record<ShipmentStatus, LucideIcon> = {
  NEW: ClipboardCheck, CONFIRMED: ClipboardCheck, PICKED_UP: PackageCheck, AT_WAREHOUSE: Warehouse, OUT_FOR_DELIVERY: Truck, DELIVERED: PackageCheck,
  FAILED_ATTEMPT: PhoneMissed, POSTPONED: CalendarClock, ON_HOLD: PauseCircle, REFUSED: Undo2, RETURNING: Undo2, RETURNED: Undo2, CANCELLED: XCircle, LOST: PackageX,
};

/**
 * Public page (no login) opened from the QR code on the label, or from the shop's link: both carry the parcel's key (`?k=`).
 * With the number alone it asks for the recipient's phone ending first (see `src/lib/trackLink.ts`), the same way for
 * numbers that do not exist. Even then it shows no name, phone or street: only status, dates, locality, sender and the cash
 * still to pay (printed on the label too), which is never shown once the parcel is closed or its personal data was removed.
 * The recipient can change the delivery here (`src/lib/recipientChange.ts`); what they wrote is not shown back, only that we have it.
 */
export default async function TrackPage({ params, searchParams }: { params: Promise<{ trackingNo: string }>; searchParams: Promise<{ k?: string | string[] }> }) {
  const typed = decodeURIComponent((await params).trackingNo);
  const parsed = parseTracking(typed);
  const trackingNo = parsed ?? typed.toUpperCase();
  const key = (await searchParams).k;
  const t = await getTranslations("track");
  const ts = await getTranslations("status");
  const locale = await getLocale();
  const s = await db.shipment.findUnique({
    where: { trackingNo },
    select: {
      trackingNo: true, trackKey: true, status: true, recipientLocality: true, desiredDate: true, deliveredAt: true, createdAt: true, codAmount: true, personalDataRemovedAt: true,
      client: { select: { name: true } },
      codPayments: { select: { amount: true } },
      events: { where: { undoneAt: null }, orderBy: { createdAt: "desc" }, select: { toStatus: true, createdAt: true, undoneAt: true } },
      changes: { where: { kind: "RECIPIENT" }, select: { data: true } },
    },
  });

  // A parcel that exists always needs its key, whatever way its number was typed; an unknown number in our format gets
  // the same answer, so the page does not tell which numbers exist.
  if (s ? !sameKey(key, s.trackKey) : parsed) {
    return (
      <div className="space-y-6">
        <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-slate-900/5 sm:px-7">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700"><LockKeyhole className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0">
              <Tracking className="!text-sm text-slate-500">{trackingNo}</Tracking>
              <h1 className="text-xl font-bold leading-tight tracking-tight text-ink-950">{t("checkTitle")}</h1>
            </div>
          </div>
          <p className="mb-4 mt-3 text-[15px] leading-relaxed text-slate-600">{t("checkIntro")}</p>
          <TrackUnlock trackingNo={trackingNo} />
          <p className="mt-4 text-[13px] leading-relaxed text-slate-500">{t("checkLink")}</p>
        </section>
        <section>
          <h2 className="mb-2 px-1 text-sm font-medium text-slate-500">{t("another")}</h2>
          <TrackForm />
        </section>
      </div>
    );
  }

  if (!s) {
    return (
      <div className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-slate-900/5">
        <EmptyState icon={PackageX} title={t("notFoundTitle")} hint={t("notFound", { tracking: trackingNo })} className="py-8" />
        <TrackForm defaultValue={trackingNo} />
      </div>
    );
  }

  const step = publicStep(s.status);
  const delivered = s.status === "DELIVERED";
  const exception = step === -1 || s.status === "FAILED_ATTEMPT" || s.status === "POSTPONED" || s.status === "ON_HOLD";
  const Icon = ICON[s.status];
  const stops: RouteStop[] = PUBLIC_STEPS.map((k, i) => ({
    key: k,
    label: t(`step.${k}`),
    state: i > step ? "todo" : i < step || delivered ? "done" : "current",
    color: delivered ? "bg-emerald-500" : i === step ? STATUS_DOT[s.status] : "bg-brand-500",
  }));
  const updated = s.events[0]?.createdAt ?? s.createdAt;
  // "On the way to you today" only on the day the courier set out with it, and never a delivery day that has passed.
  const today = todayMD();
  const late = !!lateness({ status: s.status, desiredDate: s.desiredDate, since: s.events.find((e) => e.toStatus === s.status)?.createdAt ?? updated }, today);
  // What the recipient still pays on delivery, also after a failed attempt. The page opens only with the parcel's key or the phone's last digits.
  const goingBack = FINAL_STATUSES.includes(s.status) || s.status === "REFUSED" || s.status === "RETURNING";
  const pay = goingBack || s.personalDataRemovedAt ? 0 : Math.max(0, s.codAmount - s.codPayments.reduce((a, p) => a + p.amount, 0));
  const phone = process.env.COMPANY_PHONE;
  const may = s.changes.length < MAX_RECIPIENT_CHANGES ? recipientMay(s.status) : null;
  const planned = s.desiredDate && s.desiredDate >= calendarDate(today) ? fmtDayShort(s.desiredDate, locale) : null;

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-3xl bg-white shadow-raised ring-1 ring-slate-900/5">
        <div className="brand-panel px-5 pb-6 pt-5 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Tracking className="!text-sm opacity-80">{s.trackingNo}</Tracking>
            <span className="text-xs opacity-60">{t("updated")}: {fmtDateTime(updated, locale)}</span>
          </div>
          <div className="mt-5 flex items-center gap-4">
            <div className={cx("relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-white", STATUS_DOT[s.status])}>
              {delivered ? (
                <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} strokeDasharray="1" className="animate-draw [--draw-length:1] [animation-delay:350ms] [animation-duration:520ms]" />
                </svg>
              ) : (
                <Icon className={cx("h-7 w-7", s.status === "OUT_FOR_DELIVERY" && "text-ink-950")} aria-hidden />
              )}
            </div>
            <h1 className="text-[28px] font-bold leading-tight tracking-tight">{ts(s.status)}</h1>
          </div>
          <p className="mt-4 text-[15px] leading-relaxed opacity-80">{late ? t("late") : t(`explain.${s.status}`)}</p>
        </div>

        {step >= 0 && <div className="px-2 pt-5 sm:px-5"><RouteLine stops={stops} size="lg" line={delivered ? "bg-emerald-500" : undefined} /></div>}
        {exception && !delivered && phone && (
          <div className="mx-5 mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-accent-100 px-4 py-3 text-sm font-medium text-amber-900 sm:mx-7">
            <span>{t("contactUs")}</span>
            <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 font-semibold text-amber-950 shadow-sm ring-1 ring-amber-900/10 transition-colors duration-150 hover:bg-amber-50">
              <Phone className="h-4 w-4" aria-hidden />{phone}
            </a>
          </div>
        )}

        <dl className="mt-5 divide-y divide-slate-100 border-t border-slate-100 px-5 text-[15px] sm:px-7">
          <div className="flex justify-between gap-4 py-3"><dt className="text-slate-500">{t("from")}</dt><dd className="text-right font-semibold text-slate-900">{s.client.name}</dd></div>
          {s.recipientLocality && <div className="flex justify-between gap-4 py-3"><dt className="text-slate-500">{t("to")}</dt><dd className="text-right font-semibold text-slate-900">{s.recipientLocality}</dd></div>}
          {s.deliveredAt ? (
            <div className="flex justify-between gap-4 py-3"><dt className="text-slate-500">{t("deliveredAt")}</dt><dd className="text-right font-semibold text-slate-900">{fmtDateTime(s.deliveredAt, locale)}</dd></div>
          ) : s.status === "OUT_FOR_DELIVERY" && !late ? (
            <div className="flex justify-between gap-4 py-3"><dt className="text-slate-500">{t("planned")}</dt><dd className="text-right font-semibold text-slate-900">{t("today")}</dd></div>
          ) : planned ? (
            <div className="flex justify-between gap-4 py-3"><dt className="text-slate-500">{t("planned")}</dt><dd className="text-right font-semibold text-slate-900">{planned}</dd></div>
          ) : null}
          {pay > 0 && <div className="flex items-center gap-2.5 py-3 font-semibold text-slate-900"><Banknote className="h-[18px] w-[18px] shrink-0 text-slate-500" aria-hidden /><dd>{t("payOnDelivery", { amount: formatMDL(pay) })}</dd></div>}
        </dl>
      </section>

      {(may || (s.changes.length > 0 && recipientMay(s.status))) && (
        <ChangeDelivery
          trackingNo={s.trackingNo}
          trackKey={s.trackKey}
          may={may}
          failed={s.status === "FAILED_ATTEMPT"}
          days={recipientDays({ ...s, pickedUp: wasPickedUp(s.events) }, today).map((d) => ({ value: d, label: fmtDayShort(calendarDate(d), locale) }))}
          planned={planned}
          locality={s.recipientLocality}
          noted={recipientFields(s.changes)}
        />
      )}

      <section className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-slate-900/5 sm:px-7">
        <h2 className="mb-4 text-[15px] font-semibold text-slate-900">{t("history")}</h2>
        <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-0.5 before:rounded-full before:bg-slate-100">
          {s.events.map((e, i) => (
            <li key={i} className="relative flex gap-3.5">
              <span className={cx("relative z-10 mt-1 h-4 w-4 shrink-0 rounded-full ring-4 ring-white", i === 0 ? STATUS_DOT[e.toStatus] : "border-[3px] border-slate-300 bg-white")} aria-hidden />
              <div>
                <div className={cx("text-[15px]", i === 0 ? "font-semibold text-slate-900" : "text-slate-700")}>{ts(e.toStatus)}</div>
                <div className="text-[13px] text-slate-500">{fmtDateTime(e.createdAt, locale)}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="pt-2">
        <h2 className="mb-2 px-1 text-sm font-medium text-slate-500">{t("another")}</h2>
        <TrackForm />
      </section>
    </div>
  );
}
