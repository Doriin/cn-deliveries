import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AlertTriangle, CalendarDays, CloudOff, ExternalLink, FileSpreadsheet, MapPin, Pencil, PencilLine, Phone, Printer, ShieldCheck, Store } from "lucide-react";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { StatusBadge, statusFill } from "@/components/StatusBadge";
import { RouteLine, type RouteStop } from "@/components/RouteLine";
import { BackLink, Card, Field, Input, LinkButton, Select, btnClass, colMDL, cx } from "@/components/ui";
import { recordCodAction, resolveSheetAction } from "@/app/actions/shipments";
import { recordCompensationAction } from "@/app/actions/accounts";
import { changedFields, snapshot, type SourceSnapshot } from "@/lib/sourceChanges";
import { allowedNext, codDue, COD_NOT_DUE, MAIN_FLOW, STATUS_TONE, wasPickedUp } from "@/lib/status";
import { needsBankCheck } from "@/lib/accounts";
import { chargedFees } from "@/lib/clientAccounts";
import { mapsUrl } from "@/lib/courier";
import { fmtDate, fmtDateTime, fmtDayShort, todayMD } from "@/lib/dates";
import { dateInput } from "@/lib/form";
import { baniToInput, formatKg, formatMDL } from "@/lib/money";
import { zoneName } from "@/lib/zones";
import { StatusChanger } from "./StatusChanger";
import { ChangeLines, DetailLines, PaymentFix, UndoStep } from "./Corrections";
import { LateCheck, LateStepLines } from "./LateCheck";
import { COURIER_UNDO_REASON, LATE_UNDO_REASON, undoTarget } from "@/lib/corrections";
import { loadWaiting } from "@/lib/lateSteps";
import { trackPath } from "@/lib/trackLink";
import { DeliveryAssignmentForm } from "./DeliveryAssignmentForm";
import { LIST_COOKIE, savedQuery } from "../listMemory";

const METHODS = ["CASH_RECEIPT", "CASH_NO_RECEIPT", "CARD", "TRANSFER"] as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-3 px-5 py-2.5 text-sm">
      <dt className="text-slate-600">{label}</dt>
      <dd className="col-span-2 min-w-0 whitespace-pre-line break-words text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}

export default async function ShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser(OFFICE_ROLES);
  const { id } = await params;
  const t = await getTranslations("shipments");
  const tc = await getTranslations("common");
  const ts = await getTranslations("status");
  const tr = await getTranslations("reason");
  const locale = await getLocale();
  const s = await db.shipment.findUnique({
    where: { id },
    include: {
      client: true,
      zone: true,
      courier: { select: { id: true, name: true, phone: true } },
      events: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } }, undoneBy: { select: { name: true } } } },
      changes: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
      codPayments: { orderBy: { collectedAt: "desc" }, include: { courier: { select: { name: true } } } },
      lateSteps: { where: { decision: "OFFICE" }, include: { user: { select: { name: true } }, decidedBy: { select: { name: true } } } },
      entries: { where: { kind: "COMPENSATION", reversalOfId: null, reversedBy: null }, include: { recordedBy: { select: { name: true } } } },
    },
  });
  if (!s) notFound();
  const [couriers, zones, fees, waiting] = await Promise.all([
    db.user.findMany({ where: { role: "COURIER", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.zone.findMany(),
    chargedFees([s]),
    loadWaiting({ shipmentId: s.id }),
  ]);
  const fee = fees.get(s.id)!;
  // Back to the list as it was left: same tab, filters and page.
  const list = savedQuery((await cookies()).get(LIST_COOKIE)?.value);
  const courierOptions = s.courier && !couriers.some((c) => c.id === s.courierId) ? [s.courier, ...couriers] : couriers;
  /** Steps still in force; steps undone by the office only show in the history. */
  const active = s.events.filter((e) => !e.undoneAt);
  const undo = undoTarget(s.events, s.status);
  /** What the client was given for a lost parcel, bani: goes away if the parcel turns out not to be lost. */
  const compensation = s.status === "LOST" ? s.entries[0]?.amount ?? 0 : 0;
  const codPaid = s.codPayments.reduce((a, p) => a + p.amount, 0);
  const fromShop = s.source === "SHOP";
  // What the client's sheet or shop says now against the order, while a change made after pickup waits for the office: field → [order, there].
  const sheetNow = s.sheetIssue === "CHANGED" && s.sheetPending ? (s.sheetPending as SourceSnapshot) : null;
  const sheetDiff = sheetNow && Object.fromEntries(changedFields(snapshot(s), sheetNow).map((f) => [f, [snapshot(s)[f], sheetNow[f]] as [string | number | null, string | number | null]]));
  const codLeft = codDue(s.status, s.codAmount, codPaid);
  const fixed = (bani: number) => formatMDL(bani, { fixed: true });
  /** Delivery failed, blocked or going back: the missing COD is not expected, and nothing is owed to the client for it. */
  const codNotDue = COD_NOT_DUE.includes(s.status) && codPaid < s.codAmount;
  const codGone = ["REFUSED", "RETURNING", "RETURNED", "CANCELLED", "LOST"].includes(s.status);
  const fmt = (d: Date) => fmtDateTime(d, locale);

  // On the normal journey the route shows where the parcel is; on an exception it shows how far it got.
  const at = MAIN_FLOW.indexOf(s.status);
  const exception = at === -1;
  const reached = exception ? Math.max(0, ...active.map((e) => MAIN_FLOW.indexOf(e.toStatus))) : at;
  const stops: RouteStop[] = MAIN_FLOW.map((m, i) => ({
    key: m,
    label: ts(m),
    state: i > reached ? "todo" : exception ? "active" : i < reached || m === "DELIVERED" ? "done" : "current",
    color: exception ? "bg-slate-400" : i === reached || s.status === "DELIVERED" ? statusFill(s.status === "DELIVERED" ? "DELIVERED" : m) : "bg-brand-500",
  }));
  const address = [s.recipientAddress, s.recipientLocality].filter(Boolean).join(", ");
  const next = allowedNext(s.status, wasPickedUp(s.events));
  const bad = STATUS_TONE[s.status] === "bad";

  return (
    <>
      <BackLink href={list ? `/shipments?${list}` : "/shipments"}>{t("back")}</BackLink>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="ui-page-title font-mono">{s.trackingNo}</h1>
            <StatusBadge status={s.status} size="md" />
          </div>
          <p className="ui-page-sub">{s.client.name} · {t(`source.${s.source}`)} · {fmt(s.createdAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton variant="ghost" href={trackPath(s)} target="_blank"><ExternalLink className="h-4 w-4" aria-hidden /> {t("publicPage")}</LinkButton>
          {!s.personalDataRemovedAt && (
            <>
              <LinkButton variant="secondary" href={`/shipments/${s.id}/edit`}><Pencil className="h-4 w-4" aria-hidden /> {t("editOrder")}</LinkButton>
              <LinkButton variant="secondary" href={`/labels?ids=${s.id}`} target="_blank"><Printer className="h-4 w-4" aria-hidden /> {t("printLabel")}</LinkButton>
            </>
          )}
        </div>
      </div>

      <section className="mb-5 rounded-[var(--d-r-box)] bg-white p-5 shadow-card ring-1 ring-slate-900/5 sm:px-6">
        <RouteLine stops={stops} line={exception ? "bg-slate-300" : s.status === "DELIVERED" ? statusFill("DELIVERED") : undefined} />
        {exception && (
          <div className={cx("ui-alert mt-4", bad ? "ui-alert-error" : "ui-alert-quiet")}>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <span className="font-semibold">{ts(s.status)}</span>
              {s.statusReason && <span> · {tr(s.statusReason)}</span>}
              {active[0]?.note && <div className="mt-0.5 whitespace-pre-line font-normal opacity-90">{active[0].note}</div>}
            </div>
          </div>
        )}
      </section>

      {waiting.map((w) => (
        <LateCheck
          key={w.last.id} waiting={w} codAmount={s.codAmount} moves={s.courierId !== w.last.userId} compensation={compensation} t={t} ts={ts} tr={tr} tc={tc} locale={locale}
          now={[
            ts(s.status) + (s.statusReason ? ` · ${tr(s.statusReason)}` : ""),
            active[0] && [fmt(active[0].createdAt), active[0].user?.name].filter(Boolean).join(" · "),
            `${t("lateCourier")}: ${s.courier?.name ?? "—"}`,
            // Not what is left to collect: that is nothing while the parcel is on hold.
            `${t("codAmount")}: ${fixed(s.codAmount)}${codPaid ? ` · ${t("codPaid")}: ${fixed(codPaid)}` : ""}`,
          ]}
        />
      ))}

      {(s.sheetIssue === "CHANGED" || s.sheetIssue === "REMOVED") && (
        <div className="ui-alert ui-alert-error mb-5">
          {fromShop ? <Store className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{t(fromShop ? "shopChangedTitle" : s.sheetIssue === "CHANGED" ? "sheetChangedTitle" : "sheetRemovedTitle")}</div>
            <p className="mt-0.5 font-normal">{t(s.sheetIssue === "CHANGED" ? "sheetChangedHint" : "sheetRemovedHint")}</p>
            {sheetDiff && (
              Object.keys(sheetDiff).length > 0 ? (
                <div className="mt-2 font-normal">
                  <div className="text-xs font-medium opacity-80">{t(fromShop ? "shopCompare" : "sheetCompare")}</div>
                  {DetailLines({ data: sheetDiff, t, tc, zoneLabel: (code) => code, dayLabel: (iso) => fmtDayShort(new Date(`${iso}T00:00:00Z`), locale) }).map((l, i) => <div key={i}>{l}</div>)}
                </div>
              ) : (
                <p className="mt-2 font-normal">{t(fromShop ? "shopSame" : "sheetSame")}</p>
              )
            )}
            <ActionForm action={resolveSheetAction} className="mt-3 flex flex-wrap gap-2">
              <input type="hidden" name="id" value={s.id} />
              {s.sheetIssue === "CHANGED" && <LinkButton href={`/shipments/${s.id}/edit`} variant="secondary" size="sm">{t("editOrder")}</LinkButton>}
              <SubmitButton variant="secondary" size="sm">{t(s.sheetIssue === "CHANGED" ? "sheetDone" : "sheetKeep")}</SubmitButton>
            </ActionForm>
          </div>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card flush title={t("recipient")}>
            {s.personalDataRemovedAt ? (
              <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4 text-sm text-slate-600">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                <div>
                  {s.recipientLocality && <div className="font-semibold text-ink-950">{s.recipientLocality}</div>}
                  {t("personalDataRemoved", { date: fmtDate(s.personalDataRemovedAt, locale) })}
                </div>
              </div>
            ) : (
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <div className="text-lg font-bold tracking-tight text-ink-950">{s.recipientName}</div>
                <div className="mt-0.5 text-sm text-slate-600">{address}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={`tel:${s.recipientPhone.replace(/\s/g, "")}`} className={btnClass("secondary")}>
                  <Phone className="h-4 w-4" aria-hidden /> {s.recipientPhone}
                </a>
                {s.backupPhone && (
                  <a href={`tel:${s.backupPhone.replace(/\s/g, "")}`} title={t("backupPhone")} className={btnClass("secondary")}>
                    <Phone className="h-4 w-4" aria-hidden /> {s.backupPhone} <span className="font-normal text-slate-600">· {t("backup")}</span>
                  </a>
                )}
                <a href={mapsUrl([s.recipientAddress, s.recipientLocality])} target="_blank" rel="noreferrer" aria-label={t("openMap")} title={t("openMap")} className={cx(btnClass("secondary"), "sh-only-icon")}>
                  <MapPin className="h-4 w-4" aria-hidden />
                </a>
              </div>
            </div>
            )}
            <dl className="divide-y divide-slate-100 py-1">
              <Row label={t("zone")}>{s.zone ? zoneName(s.zone, locale) : <span className="font-semibold text-red-600">{t("noZone")}</span>}</Row>
              <Row label={t("desiredDate")}>{s.desiredDate && fmtDayShort(s.desiredDate, locale)}</Row>
              {s.recipientNote && <Row label={t("recipientNote")}>{s.recipientNote}</Row>}
              <Row label={tc("notes")}>{s.notes}</Row>
            </dl>
          </Card>

          <Card flush title={t("parcel")}>
            <dl className="divide-y divide-slate-100 py-1">
              <Row label={t("type")}>{s.type === "PARCEL" ? t("typeParcel") : t("typeDocuments")}</Row>
              <Row label={t("weightKg")}>{s.weightGrams ? formatKg(s.weightGrams) : null}</Row>
              <Row label={t("pieces")}>{s.pieces}</Row>
              <Row label={t("contents")}>{s.contents}</Row>
              <Row label={t("fee")}>
                {fee < s.deliveryFee && <s className="mr-1.5 text-slate-500">{fixed(s.deliveryFee)}</s>}
                <span className="font-semibold">{fixed(fee)}</span>
                <span className="text-slate-500"> · {tc(`feeMode.${s.feeMode}`)}{s.feeOverridden && ` · ${t("manual")}`}</span>
              </Row>
              <Row label={t("sender")}>{[s.senderName, s.senderPhone, s.senderAddress].filter(Boolean).join(", ") || s.client.address}</Row>
            </dl>
          </Card>

          <Card title={t("history")}>
            <ol className="relative space-y-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-0.5 before:rounded-full before:bg-slate-100">
              {[...s.events.map((e) => ({ at: e.createdAt, e, c: null, l: null })), ...s.changes.map((c) => ({ at: c.createdAt, e: null, c, l: null })), ...s.lateSteps.map((l) => ({ at: l.madeAt, e: null, c: null, l }))]
                .sort((x, y) => y.at.getTime() - x.at.getTime())
                .map(({ e, c, l }) => {
                  if (l) {
                    return (
                      <li key={l.id} className="relative flex gap-3.5 text-sm">
                        <span className="relative z-10 mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-slate-100 ring-4 ring-white" aria-hidden><CloudOff className="h-2.5 w-2.5 text-slate-500" /></span>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-700">{t("lateNotTaken")}</div>
                          <LateStepLines step={l} t={t} ts={ts} tr={tr} tc={tc} locale={locale} />
                          <div className="mt-0.5 text-xs text-slate-400">{fmt(l.madeAt)} · {l.user.name}</div>
                          {l.decidedAt && <div className="text-xs text-slate-400">{t("lateDecidedBy", { name: l.decidedBy?.name ?? "—", time: fmt(l.decidedAt) })}</div>}
                        </div>
                      </li>
                    );
                  }
                  if (c) {
                    const { title, lines } = ChangeLines({ change: c, t, tc, zoneLabel: (code) => { const z = zones.find((x) => x.code === code); return z ? zoneName(z, locale) : code; }, dayLabel: (iso) => fmtDayShort(new Date(`${iso}T00:00:00Z`), locale) });
                    return (
                      <li key={c.id} className="relative flex gap-3.5 text-sm">
                        <span className="relative z-10 mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-amber-100 ring-4 ring-white" aria-hidden><PencilLine className="h-2.5 w-2.5 text-amber-700" /></span>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-700">{title}</div>
                          {lines.map((l, i) => <div key={i} className="mt-0.5 text-slate-600">{l}</div>)}
                          <div className="mt-0.5 text-xs text-slate-400">{fmt(c.createdAt)}{c.user && ` · ${c.user.name}`}</div>
                        </div>
                      </li>
                    );
                  }
                  const ev = e!;
                  const current = ev.id === active[0]?.id;
                  return (
                    <li key={ev.id} className="relative flex gap-3.5 text-sm">
                      <span className={cx("relative z-10 mt-0.5 h-4 w-4 shrink-0 rounded-full ring-4 ring-white", current ? statusFill(ev.toStatus) : "border-[3px] border-slate-300 bg-white")} aria-hidden />
                      <div className="min-w-0">
                        <div className={cx(ev.undoneAt ? "text-slate-400 line-through" : current ? "font-semibold text-slate-900" : "font-medium text-slate-700")}>
                          {ts(ev.toStatus)}{ev.reason && <span className="font-normal text-slate-500"> · {tr(ev.reason)}</span>}
                        </div>
                        {ev.undoneAt && (
                          <div className="mt-0.5 text-[13px] text-red-700">
                            {t("undoneBy", { name: ev.undoneBy?.name ?? "—", time: fmt(ev.undoneAt) })}{ev.undoReason && `: ${ev.undoReason === COURIER_UNDO_REASON ? t("undoneByCourier") : ev.undoReason === LATE_UNDO_REASON ? t("undoneByLate") : ev.undoReason}`}
                          </div>
                        )}
                        {ev.note && <div className="mt-0.5 whitespace-pre-line text-slate-600">{ev.note}</div>}
                        {ev.receivedBy && <div className="mt-0.5 text-slate-600">{t("receivedBy")}: {ev.receivedBy}</div>}
                        {(ev.photoPath || ev.signaturePath) && (
                          <div className="mt-2 flex gap-2">
                            {ev.photoPath && (
                              <a href={`/api/files/${ev.photoPath}`} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl ring-1 ring-slate-200 transition-shadow duration-150 hover:shadow-raised">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`/api/files/${ev.photoPath}`} alt={t("photo")} className="h-24 w-32 object-cover" />
                              </a>
                            )}
                            {ev.signaturePath && (
                              <a href={`/api/files/${ev.signaturePath}`} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 transition-shadow duration-150 hover:shadow-raised">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`/api/files/${ev.signaturePath}`} alt={t("signature")} className="h-24 w-40 object-contain" />
                              </a>
                            )}
                          </div>
                        )}
                        <div className="mt-0.5 text-xs text-slate-400">{fmt(ev.createdAt)}{ev.user && ` · ${ev.user.name}`}</div>
                        {ev.arrivedAt && <div className="text-xs text-slate-400">{t("lateArrived", { time: fmt(ev.arrivedAt) })}</div>}
                      </div>
                    </li>
                  );
                })}
            </ol>
          </Card>
        </div>

        <div className="space-y-5 lg:sticky lg:top-20">
          <Card title={next.length ? t("nextStep") : t("currentStatus")}>
            <StatusChanger key={s.status} id={s.id} next={next} today={todayMD()} />
            {/* Keyed by the step, so after an undo the form starts closed and empty for the step before. */}
            {undo && <UndoStep key={undo.event.id} shipmentId={s.id} eventId={undo.event.id} step={ts(undo.event.toStatus)} back={ts(undo.back)} compensation={compensation} t={t} />}
          </Card>

          {s.status === "LOST" && (
            <Card title={t("compensation")}>
              {s.entries[0] ? (
                <>
                  <div className="text-2xl font-bold tracking-tight text-ink-950 tabular-nums">{colMDL(s.entries[0].amount)}</div>
                  <p className="mt-1 text-[13px] text-slate-600">{[fmt(s.entries[0].createdAt), s.entries[0].recordedBy?.name, s.entries[0].note].filter(Boolean).join(" · ")}</p>
                  <Link href={`/clients/${s.clientId}/account`} className="mt-2 inline-flex text-sm font-medium text-brand-700 hover:underline">{t("compensationInAccount")}</Link>
                </>
              ) : (
                <ActionForm action={recordCompensationAction} className="grid gap-3">
                  <input type="hidden" name="shipmentId" value={s.id} />
                  <p className="text-[13px] text-slate-600">{t("compensationHint")}</p>
                  <Field label={t("amount")}><Input name="amount" inputMode="decimal" required autoComplete="off" defaultValue={s.codAmount ? baniToInput(s.codAmount) : ""} /></Field>
                  <Field label={t("statusNote")}><Input name="note" autoComplete="off" maxLength={500} /></Field>
                  <SubmitButton variant="secondary" className="w-full">{t("compensationButton")}</SubmitButton>
                </ActionForm>
              )}
            </Card>
          )}

          <Card title={t("cod")}>
            {s.codAmount === 0 ? (
              <p className="text-sm text-slate-600">{t("noCod")}</p>
            ) : (
              <>
                <div className="text-[13px] text-slate-600">{t("codDue")}</div>
                <div className="text-2xl font-bold tracking-tight text-ink-950 tabular-nums">{colMDL(codLeft)}</div>
                <div className="mt-0.5 text-[13px] text-slate-600 tabular-nums">{t("codPaid")}: {fixed(codPaid)} / {fixed(s.codAmount)}</div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                  <div className={cx("h-full origin-left animate-grow-x rounded-full", codNotDue ? "bg-slate-300" : codLeft ? "bg-accent-500" : "bg-emerald-500")} style={{ width: `${Math.min(100, (codPaid / s.codAmount) * 100)}%` }} />
                </div>
                {(codNotDue || !codLeft) && (
                  <p className={cx("mt-2 text-[13px] font-medium", codNotDue ? "text-slate-600" : "text-emerald-700")}>
                    {codNotDue ? t(codGone ? "codNone" : "codPaused") : t("codDone")}
                  </p>
                )}
                {s.codPayments.length > 0 && (
                  <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-sm">
                    {s.codPayments.map((p) => (
                      <li key={p.id} className="py-2">
                        <div className="flex justify-between gap-2"><span className="font-medium">{tc(`method.${p.method}`)}</span><span className="font-semibold tabular-nums">{fixed(p.amount)}</span></div>
                        <div className="text-xs text-slate-600">{fmt(p.collectedAt)}{p.receiptNo && ` · ${t("receiptNo")} ${p.receiptNo}`}{p.courier && ` · ${p.courier.name}`}</div>
                        {needsBankCheck(p.method) && (
                          <div className={cx("text-xs font-medium", p.confirmedAt ? "text-emerald-700" : "text-amber-800")}>{p.confirmedAt ? t("bankConfirmedOn", { date: fmt(p.confirmedAt) }) : t("bankWaiting")}</div>
                        )}
                        <PaymentFix shipmentId={s.id} payment={p} t={t} tc={tc} />
                      </li>
                    ))}
                  </ul>
                )}
                {codLeft > 0 && (
                  <ActionForm action={recordCodAction} className="mt-4 grid gap-3 border-t border-slate-100 pt-4">
                    <input type="hidden" name="id" value={s.id} />
                    <div className="grid grid-cols-2 gap-3">
                      <Field label={t("amount")}><Input name="amount" inputMode="decimal" required defaultValue={baniToInput(codLeft)} /></Field>
                      <Field label={t("receiptNo")}><Input name="receiptNo" inputMode="numeric" autoComplete="off" /></Field>
                    </div>
                    <Field label={t("method")}>
                      <Select name="method" defaultValue="CASH_RECEIPT">
                        {METHODS.map((m) => <option key={m} value={m}>{tc(`method.${m}`)}</option>)}
                      </Select>
                    </Field>
                    <SubmitButton variant="secondary" className="w-full">{t("recordCod")}</SubmitButton>
                  </ActionForm>
                )}
              </>
            )}
          </Card>

          <Card title={t("delivery")}>
            {s.courier && (
              <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 pb-4 text-sm">
                <span className="font-semibold text-slate-900">{s.courier.name}</span>
                {s.courier.phone && (
                  <a href={`tel:${s.courier.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                    <Phone className="h-3.5 w-3.5" aria-hidden />{s.courier.phone}
                  </a>
                )}
                <Link href={`/couriers/${s.courier.id}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden />{t("courierDay")}
                </Link>
              </div>
            )}
            <DeliveryAssignmentForm id={s.id} courierId={s.courierId} desiredDate={dateInput(s.desiredDate)} couriers={courierOptions} />
          </Card>
        </div>
      </div>
    </>
  );
}
