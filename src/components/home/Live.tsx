import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowLeftRight, Undo2, Banknote, CalendarClock, ChevronRight, Clock, CloudOff, FileSpreadsheet, Landmark, MapPinOff, MessageSquare, PackagePlus, Phone, RefreshCw, Store, Truck, UserPlus } from "lucide-react";
import type { PaymentMethod } from "@prisma/client";
import type { Day, DayCourier, DayParcel, DayTask } from "@/lib/day";
import type { RecipientChanged, TakenParcel } from "@/lib/claims";
import type { Reminder } from "@/lib/companyData";
import type { Waiting } from "@/lib/lateSteps";
import { addDays, fmtDateTime, fmtDayLong, fmtDayShort } from "@/lib/dates";
import { assignCourierAction, bulkAction, changeStatusAction } from "@/app/actions/shipments";
import { ActionForm } from "@/components/ActionForm";
import { DayButton } from "@/components/DayButton";
import { SubmitButton } from "@/components/SubmitButton";
import { btnClass, LinkButton } from "@/components/ui";
import { AssignMenu, ConfirmOrder, ReceiveCash, ReturnToSender } from "@/components/day/shared";
import { Columns, SegBar, type Part } from "./charts";
import { TaskBoard, type TaskGroup } from "./TaskBoard";
import { Tips } from "./Tips";
import { formats, GROUP_HREF, GROUP_ORDER, groupColor, reasonOrStatus } from "./format";

const METHODS: PaymentMethod[] = ["CASH_RECEIPT", "CASH_NO_RECEIPT", "CARD", "TRANSFER"];
const HOUR_FROM = 8;
const HOUR_TO = 20;

type Flow = { hours: { today: number[]; typical: number[] }; paid: Record<PaymentMethod, number> };

/** The live half of the homepage: today's progress, money, what needs the office, and each courier. */
export async function Live({ day, flow, reminders, taken, recipients }: { day: Day; flow: Flow; reminders: Reminder[]; taken: TakenParcel[]; recipients: RecipientChanged[] }) {
  const [t, tg, tr, ts, tc, tn, locale] = await Promise.all([
    getTranslations("home"), getTranslations("day.group"), getTranslations("reason"), getTranslations("status"), getTranslations("common"), getTranslations("track.noted"), getLocale(),
  ]);
  const f = formats(locale);
  const parts: Part[] = GROUP_ORDER.map((g) => ({ key: g, label: tg(g), value: day.counts[g], color: groupColor(g), href: GROUP_HREF[g] }));
  const hours = Array.from({ length: HOUR_TO - HOUR_FROM }, (_, i) => HOUR_FROM + i);
  const [hh, mm] = day.now.time.split(":").map(Number);
  const nowAt = hh + mm / 60 - HOUR_FROM;
  const paidTotal = METHODS.reduce((a, m) => a + flow.paid[m], 0);
  const methodColor: Record<PaymentMethod, string> = { CASH_RECEIPT: "var(--hm-cash)", CASH_NO_RECEIPT: "var(--hm-cash-2)", CARD: "var(--hm-card)", TRANSFER: "var(--hm-transfer)" };
  const pctDone = day.counts.all ? day.counts.done / day.counts.all : 0;

  return (
    <section className="hm-live" aria-labelledby="hm-today">
      <header className="hm-head">
        <h1 id="hm-today" className="ui-page-title">{t("today")} <span>· {fmtDayLong(new Date(), locale)}</span></h1>
        <p className="hm-sync"><i aria-hidden />{t("live", { time: day.now.time })}</p>
      </header>

      <Tips className="hm-card hm-day">
        <p className="hm-big"><b>{day.counts.done}</b><span>/ {day.counts.all}</span></p>
        <p className="hm-day-sub">{t("deliveredToday", { pct: f.pct(pctDone) })}<span>{t("createdToday", { count: day.createdToday })}</span></p>
        <SegBar parts={parts} thick />
      </Tips>

      <div className="hm-grid hm-grid-ops">
        <TaskBoard groups={taskGroups({ day, reminders, taken, recipients, t, tr, ts, tn, f, locale })} />
        <Tips className="hm-side">
          <section className="hm-card hm-couriers" aria-labelledby="hm-couriers">
            <h2 id="hm-couriers" className="hm-h">{t("couriers")}</h2>
            {day.couriers.length === 0 ? <p className="hm-empty">{t("noCouriers")}</p> : (
              <ul>{day.couriers.map((c) => <CourierRow key={c.id} c={c} t={t} f={f} />)}</ul>
            )}
          </section>

          <article className="hm-card hm-money">
            <h2 className="hm-h">{t("moneyToday")}</h2>
            <dl className="hm-kv">
              <div className="lead"><dt>{t("collected")}</dt><dd>{f.mdl(paidTotal)}</dd></div>
            </dl>
            {paidTotal > 0 && (
              <>
                <SegBar legend={false} parts={METHODS.map((m) => ({ key: m, label: tc(`method.${m}`), value: flow.paid[m], color: methodColor[m], tip: `${tc(`method.${m}`)}\n${f.mdl(flow.paid[m])}` }))} />
                <ul className="hm-legend small">
                  {METHODS.filter((m) => flow.paid[m] > 0).map((m) => <li key={m}><i style={{ background: methodColor[m] }} />{tc(`method.${m}`)}<b>{f.mdl(flow.paid[m])}</b></li>)}
                </ul>
              </>
            )}
            <dl className="hm-kv">
              <div><dt>{t("toCollectRoad")}</dt><dd>{f.mdl(day.sums.road)}</dd></div>
              <div><dt>{t("atDepot")}</dt><dd>{f.mdl(day.sums.depot)}</dd></div>
              <div><dt><Link href="/cod">{t("cashWithCouriers")}</Link></dt><dd>{f.mdl(day.sums.cashHeld)}</dd></div>
            </dl>
          </article>

          <article className="hm-card hm-hours">
            <h2 className="hm-h">{t("perHour")}<span>{t("perHourHint")}</span></h2>
            <Columns
              label={t("perHour")}
              height={104}
              bars={[{ name: t("todaySeries"), values: hours.map((h) => flow.hours.today[h]), color: "var(--hm-a)" }]}
              line={{ name: t("usualSeries"), values: hours.map((h) => Math.round(flow.hours.typical[h] * 10) / 10), color: "var(--hm-ghost)", dashed: true }}
              nowAt={nowAt}
              xLabel={(i) => (i % 2 === 0 ? String(hours[i]).padStart(2, "0") : null)}
              fmt={(v) => f.one(v)}
              tipTitle={(i) => `${String(hours[i]).padStart(2, "0")}:00–${String(hours[i] + 1).padStart(2, "0")}:00`}
            />
          </article>
        </Tips>
      </div>
    </section>
  );
}

type T = Awaited<ReturnType<typeof getTranslations>>;
type Tr = T;
type Ts = T;
type F = ReturnType<typeof formats>;

/** Documents and inspections that ran out or soon will: one row, however many there are. */
async function Renewals({ reminders }: { reminders: Reminder[] }) {
  const [t, tc, locale] = await Promise.all([getTranslations("home"), getTranslations("company"), getLocale()]);
  const name = (r: Reminder) => `${r.who}: ${r.what === "OTHER" ? r.title : tc(`doc.${r.what}`)}, ${fmtDayShort(r.date, locale)}`;
  const one = reminders.length === 1 ? reminders[0] : null;
  return (
    <li data-tone={reminders.some((r) => r.state === "expired") ? "bad" : "assign"}>
      <CalendarClock size={16} aria-hidden />
      <div className="txt"><b>{one ? name(one) : t("remindersTitle", { count: reminders.length })}</b><span>{one ? tc(`expiry.${one.state}`, { date: fmtDayShort(one.date, locale) }) : reminders.slice(0, 3).map(name).join(" · ")}</span></div>
      <div className="acts"><LinkButton href={one || reminders.every((r) => r.href === reminders[0].href) ? reminders[0].href : reminders[0].href.replace(/\/[^/]+$/, "")} variant="secondary" size="sm">{t("reminderSee")}</LinkButton></div>
    </li>
  );
}

/**
 * Parcels a courier took over from another courier today: worth a look, since the parcel and its money moved without the
 * office. Linked one by one.
 */
function Taken({ taken, t }: { taken: TakenParcel[]; t: T }) {
  const one = taken.length === 1 ? taken[0] : null;
  return (
    <li data-tone="assign">
      <ArrowLeftRight size={16} aria-hidden />
      <div className="txt">
        <b>{one ? t("takenOne", { from: one.from, to: one.to }) : t("takenMany", { count: taken.length })}</b>
        <span>
          {taken.slice(0, 4).map((p, i) => (
            <span key={`${p.shipmentId}${i}`}>{i > 0 && " · "}<Link href={`/shipments/${p.shipmentId}`} className="underline-offset-2 hover:underline">{p.trackingNo}</Link>{!one && ` ${p.from} → ${p.to}`}</span>
          ))}
        </span>
      </div>
      {one && <div className="acts"><LinkButton href={`/shipments/${one.shipmentId}`} variant="secondary" size="sm">{t("open")}</LinkButton></div>}
    </li>
  );
}

/** Deliveries their recipients changed today on the tracking page: already saved, but the day's plan may need another look. */
function Recipients({ changed, t, tn }: { changed: RecipientChanged[]; t: T; tn: T }) {
  const one = changed.length === 1 ? changed[0] : null;
  const what = (c: RecipientChanged) => c.fields.map((f) => tn(f)).join(", ");
  return (
    <li data-tone="assign">
      <MessageSquare size={16} aria-hidden />
      <div className="txt">
        <b>{one ? t("recipientOne", { name: one.who }) : t("recipientMany", { count: changed.length })}</b>
        <span>
          {changed.slice(0, 4).map((c, i) => (
            <span key={c.shipmentId}>{i > 0 && " · "}<Link href={`/shipments/${c.shipmentId}`} className="underline-offset-2 hover:underline">{one ? c.trackingNo : c.who}</Link>: {what(c)}</span>
          ))}
        </span>
      </div>
      {one && <div className="acts"><LinkButton href={`/shipments/${one.shipmentId}`} variant="secondary" size="sm">{t("open")}</LinkButton></div>}
    </li>
  );
}

/** One thing to settle: what it is, what the office needs to know to settle it, and the buttons that do. */
function Task({ tone, icon: Icon, title, href, sub, children }: { tone: string; icon: ComponentType<{ size?: number }>; title: ReactNode; href?: string; sub: ReactNode[]; children?: ReactNode }) {
  const parts = sub.filter(Boolean);
  return (
    <li data-tone={tone}>
      <Icon size={16} />
      <div className="txt">
        {href ? <Link href={href}><b>{title}</b></Link> : <b>{title}</b>}
        {parts.length > 0 && <span className="bits">{parts.map((p, i) => <span key={i}>{p}</span>)}</span>}
      </div>
      {children && <div className="acts">{children}</div>}
    </li>
  );
}

const Tel = ({ phone, label }: { phone: string; label: string }) => (
  <a className={btnClass("secondary", "sm")} href={`tel:${phone.replace(/[^\d+]/g, "")}`} title={label} aria-label={`${label}: ${phone}`}><Phone size={14} aria-hidden />{phone}</a>
);

/** What changed on a parcel while its driver had no signal (`LateStep.problem`). */
const WHY = ["notYourParcel", "statusChanged", "codChanged"];

/** Everything the office has to settle, by kind; a kind with nothing in it is left out. */
function taskGroups({ day, reminders, taken, recipients, t, tr, ts, tn, f, locale }: { day: Day; reminders: Reminder[]; taken: TakenParcel[]; recipients: RecipientChanged[]; t: T; tr: Tr; ts: Ts; tn: T; f: F; locale: string }): TaskGroup[] {
  const tomorrow = addDays(day.date, 1);
  const phoneOf = new Map(day.couriers.map((c) => [c.id, c.phone]));
  const place = (p: DayParcel) => `${p.who}${p.city ? `, ${p.city}` : ""}`;
  const open = (p: DayParcel) => `/shipments/${p.id}`;

  const problem = (p: DayParcel) => (
    <Task key={p.id} tone="bad" icon={AlertTriangle} href={open(p)} title={place(p)}
      sub={[<em key="r">{reasonOrStatus(p.status, p.reason, tr, ts)}</em>, p.attempts > 0 && t("attempt", { n: p.attempts }), p.recipientNote && <q key="q">{p.recipientNote}</q>, p.client, p.courierName, p.cod > 0 && f.mdl(p.cod)]}>
      <Tel phone={p.phone} label={t("call")} />
      {p.status === "FAILED_ATTEMPT" && <DayButton action={changeStatusAction} name="newDate" fields={{ id: p.id, to: "POSTPONED" }} min={tomorrow} label={t("reschedule")} />}
      {p.status === "REFUSED" && <ReturnToSender parcel={p} variant="secondary" size="sm">{t("returnToSender")}</ReturnToSender>}
    </Task>
  );
  const stuck = (p: DayParcel) => (
    <Task key={p.id} tone="bad" icon={Undo2} href={open(p)} title={place(p)}
      sub={[<em key="r">{p.stuck === "attempts" ? t("stuckAttempts", { count: p.attempts }) : t("stuckDays", { count: p.daysWaiting })}</em>, p.client, p.cod > 0 && f.mdl(p.cod)]}>
      <Tel phone={p.phone} label={t("call")} />
      <ReturnToSender parcel={p} variant="secondary" size="sm">{t("returnToSender")}</ReturnToSender>
    </Task>
  );
  const sheet = (p: DayParcel) => (
    <Task key={p.id} tone="bad" icon={p.fromShop ? Store : FileSpreadsheet} href={open(p)} title={t(p.fromShop ? "shopChanged" : p.sheetIssue === "CHANGED" ? "sheetChanged" : "sheetRemoved", { name: p.who })} sub={[p.client, ts(p.status)]}>
      <LinkButton href={open(p)} variant="secondary" size="sm">{t("open")}</LinkButton>
    </Task>
  );
  const late = (p: DayParcel) => {
    const road = p.late!.kind === "road";
    const driver = p.courierId ? phoneOf.get(p.courierId) : null;
    return (
      <Task key={p.id} tone="bad" icon={Clock} href={open(p)} title={place(p)}
        sub={[<em key="r">{road ? t("lateRoad", { days: p.late!.days }) : t("lateDate", { date: fmtDayShort(p.desiredDate!, locale) })}</em>, !road && ts(p.status), p.client, p.courierName]}>
        {road && driver && <Tel phone={driver} label={t("callDriver")} />}
        {p.status === "NEW" ? <ConfirmOrder parcel={p} variant="secondary" size="sm">{t("confirm")}</ConfirmOrder>
          : !p.courierId ? <AssignMenu parcel={p} options={day.courierOptions} label={t("assign")} />
          : !road && <DayButton action={assignCourierAction} name="desiredDate" fields={{ id: p.id, courierId: p.courierId, seenCourier: p.courierId, seenDate: p.desiredDate!.toISOString().slice(0, 10) }} min={day.date} label={t("reschedule")} />}
        {road && <LinkButton href={open(p)} variant="secondary" size="sm">{t("open")}</LinkButton>}
      </Task>
    );
  };
  const fresh = (p: DayParcel) => (
    <Task key={p.id} tone="new" icon={PackagePlus} href={open(p)} title={place(p)} sub={[p.client, p.phone, p.cod > 0 && f.mdl(p.cod), p.desiredDate && fmtDayShort(p.desiredDate, locale)]}>
      <ConfirmOrder parcel={p} variant="secondary" size="sm">{t("confirm")}</ConfirmOrder>
    </Task>
  );
  const assign = (p: DayParcel) => (
    <Task key={p.id} tone="assign" icon={UserPlus} href={open(p)} title={place(p)} sub={[ts(p.status), p.group === "pickup" ? p.client : p.addr]}>
      <AssignMenu parcel={p} options={day.courierOptions} label={t("assign")} />
    </Task>
  );
  const zone = (p: DayParcel) => (
    <Task key={p.id} tone="zone" icon={MapPinOff} href={open(p)} title={place(p)} sub={[p.addr, p.client]}>
      <LinkButton href={`${open(p)}/edit`} variant="secondary" size="sm">{t("fix")}</LinkButton>
    </Task>
  );

  const check = ({ last: s }: Waiting) => (
    <Task key={s.id} tone="bad" icon={CloudOff} href={`/shipments/${s.shipmentId}`} title={[s.shipment.recipientName, s.shipment.recipientLocality].filter(Boolean).join(", ") || s.shipment.trackingNo}
      sub={[<em key="r">{t("checkDid", { name: s.user.name, step: ts(s.toStatus), time: fmtDateTime(s.madeAt, locale) })}</em>, t(`checkWhy.${WHY.includes(s.problem) ? s.problem : "other"}`), s.shipment.client.name]}>
      <LinkButton href={`/shipments/${s.shipmentId}`} variant="secondary" size="sm">{t("check")}</LinkButton>
    </Task>
  );

  const of = <K extends DayTask["kind"]>(kind: K) => day.tasks.filter((k): k is Extract<DayTask, { kind: K }> => k.kind === kind);
  const confirm = of("confirm");
  const groups: TaskGroup[] = [
    { key: "check", label: t("group.check"), bad: true, rows: of("check").map((k) => check(k.waiting)) },
    { key: "problem", label: t("group.problem"), bad: true, rows: [...of("problem").map((k) => problem(k.parcel)), ...of("stuck").map((k) => stuck(k.parcel)), ...of("sheet").map((k) => sheet(k.parcel))] },
    { key: "late", label: t("group.late"), bad: true, rows: of("late").map((k) => late(k.parcel)) },
    {
      key: "confirm", label: t("group.confirm"), rows: confirm.map((k) => fresh(k.parcel)),
      action: confirm.length > 1 && (
        <ActionForm action={bulkAction} className="contents">
          {confirm.map((k) => <input key={k.parcel.id} type="hidden" name="ids" value={k.parcel.id} />)}
          <input type="hidden" name="op" value="status" />
          <input type="hidden" name="to" value="CONFIRMED" />
          <SubmitButton variant="ghost" size="sm">{t("confirmAll", { count: confirm.length })}</SubmitButton>
        </ActionForm>
      ),
    },
    { key: "assign", label: t("group.assign"), rows: of("assign").map((k) => assign(k.parcel)) },
    { key: "zone", label: t("group.zone"), rows: of("zone").map((k) => zone(k.parcel)) },
    {
      key: "money", label: t("group.money"),
      rows: [
        ...of("cash").map(({ courier: c }) => (
          <Task key={c.id} tone="cash" icon={Banknote} title={t("cashTask", { name: c.name, amount: f.mdl(c.cash) })} sub={[t("payments", { count: c.cashPayments })]}>
            <ReceiveCash courier={c} variant="secondary" size="sm">{t("receive")}</ReceiveCash>
          </Task>
        )),
        ...of("bank").map((k) => (
          <Task key="bank" tone="cash" icon={Landmark} title={t("bankTask", { count: k.count })} sub={[f.mdl(k.amount)]}>
            <LinkButton href="/cod" variant="secondary" size="sm">{t("check")}</LinkButton>
          </Task>
        )),
      ],
    },
    {
      key: "other", label: t("group.other"),
      rows: [
        recipients.length > 0 && <Recipients key="recipients" changed={recipients} t={t} tn={tn} />,
        taken.length > 0 && <Taken key="taken" taken={taken} t={t} />,
        reminders.length > 0 && <Renewals key="renewals" reminders={reminders} />,
        ...of("sync").map((k) => (
          <Task key="sync" tone="bad" icon={RefreshCw} title={t("syncErrors", { count: k.count })} sub={[]}>
            <LinkButton href="/sync" variant="secondary" size="sm">{t("open")}</LinkButton>
          </Task>
        )),
      ].filter(Boolean),
    },
  ];
  return groups.filter((g) => g.rows.length > 0);
}

function CourierRow({ c, t, f }: { c: DayCourier; t: T; f: F }) {
  const failed = c.stops.filter((s) => s.group === "bad").length;
  const share = (n: number) => `${c.total ? (n / c.total) * 100 : 0}%`;
  const state = c.total === 0 ? t("courierFree") : c.left === 0 ? t("courierDone") : c.now ? t("courierAt", { place: c.now.city ?? c.now.who }) : t("courierWaiting");
  return (
    <li>
      <Link href={`/couriers/${c.id}`} className="hm-courier">
        <span className="ava" aria-hidden>{c.initials}</span>
        <span className="who"><b>{c.name}</b><span>{state}</span></span>
        <span className="num"><b>{c.done}</b>/{c.total}</span>
        <ChevronRight className="go" size={16} aria-hidden />
        <span className="bar" aria-hidden><span className="ok" style={{ width: share(c.done) }} /><span className="bad" style={{ width: share(failed) }} /></span>
        <span className="meta">
          <span><Truck size={13} aria-hidden />{t("stopsLeft", { count: c.left })}</span>
          {c.cash > 0 && <span><Banknote size={13} aria-hidden />{f.mdl(c.cash)}</span>}
        </span>
      </Link>
    </li>
  );
}
