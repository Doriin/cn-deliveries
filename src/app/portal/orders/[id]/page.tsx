import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ExternalLink, Pencil, Phone } from "lucide-react";
import { ConfirmSubmit } from "@/app/(office)/shipments/[id]/ConfirmSubmit";
import { cancelOrder, saveBackupPhone } from "@/app/actions/portal";
import { RouteLine, type RouteStop } from "@/components/RouteLine";
import { StatusBadge } from "@/components/StatusBadge";
import { SubmitButton } from "@/components/SubmitButton";
import { Alert, Card, Input, LinkButton, btnClass, cx } from "@/components/ui";
import { orderEffect } from "@/lib/accounts";
import { requireClient } from "@/lib/auth";
import { chargedFees } from "@/lib/clientAccounts";
import { fmtDate, fmtDateTime, fmtDayShort } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatKg, formatMDL } from "@/lib/money";
import { canChange, canSetBackupPhone } from "@/lib/portal";
import { recipientFields } from "@/lib/recipientChange";
import { FINAL_STATUSES, STATUS_DOT } from "@/lib/status";
import { PUBLIC_STEPS, publicStep } from "@/lib/tracking-public";
import { zoneName } from "@/lib/zones";
import { CallUs, PortalForm } from "../../PortalForm";
import { trackPath } from "@/lib/trackLink";
import { telHref } from "../../tel";
import { ShareLink } from "./ShareLink";

const Tel = ({ phone }: { phone: string }) => <a href={telHref(phone)} className="text-brand-700 hover:underline">{phone}</a>;
/** What a failed attempt asks of the client: a backup phone when the recipient could not be reached, otherwise a word with us. */
const FAILED_ADVICE = ["WRONG_ADDRESS", "NO_MONEY", "OTHER"] as const;

function Row({ label, children, sum }: { label: string; children: React.ReactNode; sum?: boolean }) {
  return <div className={sum ? "pt-sum" : undefined}><dt>{label}</dt><dd>{children || <span className="text-slate-300">—</span>}</dd></div>;
}

/** One of the client's orders: where it is, what it costs, and the proof once it is delivered. */
export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { client } = await requireClient();
  const { id } = await params;
  const { created } = await searchParams;
  const t = await getTranslations("portal");
  const ta = await getTranslations("account");
  const tc = await getTranslations("common");
  const tk = await getTranslations("track");
  const tr = await getTranslations("reason");
  const ts = await getTranslations("shipments");
  const tst = await getTranslations("status");
  const locale = await getLocale();
  const s = await db.shipment.findFirst({
    where: { id, clientId: client.id },
    include: {
      zone: true,
      codPayments: { select: { amount: true } },
      // Only the steps still in force, and nothing the staff wrote for themselves.
      changes: { where: { kind: "RECIPIENT" }, orderBy: { createdAt: "desc" }, select: { data: true, createdAt: true } },
      events: { where: { undoneAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, toStatus: true, reason: true, createdAt: true, receivedBy: true, photoPath: true, signaturePath: true } },
    },
  });
  if (!s) notFound();

  const fee = (await chargedFees([s])).get(s.id)!;
  const paid = s.codPayments.reduce((a, p) => a + p.amount, 0);
  const effect = orderEffect({ status: s.status, codPaid: paid, deliveryFee: fee, feeMode: s.feeMode, codFeeBps: s.codFeeBps });
  const change = canChange(s.status);
  // Before pickup the whole order can be changed; after it, the backup phone still can.
  const backupForm = !change && canSetBackupPhone(s.status);
  // Who got the parcel: the recipient, or the client themself when it came back.
  const delivery = s.status === "DELIVERED" || s.status === "RETURNED" ? s.events.find((e) => e.toStatus === s.status && (s.status === "DELIVERED" || e.receivedBy)) : undefined;
  const files = delivery ? ([["photo", delivery.photoPath], ["signature", delivery.signaturePath]] as const).filter(([, path]) => path) : [];

  // Off the normal journey (refused, returned, cancelled) the line shows how far the parcel got.
  const now = publicStep(s.status);
  const off = now === -1;
  const step = off ? Math.max(0, ...s.events.map((e) => publicStep(e.toStatus))) : now;
  const phone = process.env.COMPANY_PHONE || undefined;
  // A parcel on its way back keeps the reason it was sent back for.
  const reason = s.statusReason ?? (s.status === "RETURNING" || s.status === "RETURNED" ? (s.events.find((e) => e.reason)?.reason ?? null) : null);
  const failed = s.status === "FAILED_ATTEMPT" ? (FAILED_ADVICE.find((r) => r === reason) ?? (reason === "NO_ANSWER" || reason === "ABSENT" ? null : "OTHER")) : null;
  const askBackup = s.status === "FAILED_ATTEMPT" && !failed;
  const done = s.status === "DELIVERED";
  const stops: RouteStop[] = PUBLIC_STEPS.map((k, i) => ({
    key: k,
    label: tk(`step.${k}`),
    state: i > step ? "todo" : off ? "active" : i < step || done ? "done" : "current",
    color: off ? "bg-slate-400" : done ? "bg-emerald-500" : i === step ? STATUS_DOT[s.status] : "bg-brand-500",
  }));

  return (
    <>
      <Link href="/portal" className="mb-3 inline-flex h-8 items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900"><ArrowLeft className="h-4 w-4" aria-hidden />{t("nav.orders")}</Link>
      {created && s.status === "NEW" && <div className="mb-5"><Alert kind="success">{t("sent", { tracking: s.trackingNo, name: s.recipientName })}</Alert></div>}

      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-ink-950">{s.trackingNo}</h1>
            <StatusBadge status={s.status} size="md" />
            {reason && <span className="text-sm text-slate-500">{tr(reason)}</span>}
          </div>
          <p className="mt-1.5 text-sm text-slate-500">{t("placed", { date: fmtDateTime(s.createdAt, locale) })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!FINAL_STATUSES.includes(s.status) && <a href={telHref(s.recipientPhone)} className={btnClass("secondary", "md")}><Phone className="h-4 w-4" aria-hidden />{t("callRecipient")}</a>}
          <div className="flex flex-wrap items-center max-sm:order-last max-sm:-ml-2">
            <LinkButton variant="ghost" className="max-sm:px-2" href={trackPath(s)} target="_blank"><ExternalLink className="h-4 w-4" aria-hidden />{t("recipientPage")}</LinkButton>
            <ShareLink className="max-sm:px-2" path={trackPath(s)} title={t("shareTitle", { tracking: s.trackingNo })} />
          </div>
          {change && (
            <>
              <LinkButton variant="secondary" href={`/portal/orders/${s.id}/edit`}><Pencil className="h-4 w-4" aria-hidden />{t("edit")}</LinkButton>
              <PortalForm action={cancelOrder} phone={phone} className="contents">
                <input type="hidden" name="id" value={s.id} />
                <ConfirmSubmit variant="secondary" message={t("cancelConfirm", { tracking: s.trackingNo })}>{t("cancel")}</ConfirmSubmit>
              </PortalForm>
            </>
          )}
        </div>
      </div>

      <section className="mb-8 mt-7">
        <RouteLine stops={stops} line={off ? "bg-slate-300" : done ? "bg-emerald-500" : undefined} />
        {change && <p className="mt-3 text-center text-sm text-slate-500">{t("until")}</p>}
        {failed && (
          <p className="mt-3 text-center text-sm font-medium text-amber-800">
            {t(`failed.${failed}`)}
            {phone && <CallUs phone={phone} className="ml-2 align-middle" />}
          </p>
        )}
      </section>

      <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-2">
        <div className="space-y-8">
          <Card flush title={ts("recipient")}>
            <dl className="pt-dl">
              {s.personalDataRemovedAt ? (
                <>
                  <Row label={ts("address")}>{s.recipientLocality}</Row>
                  <p className="py-3 text-sm text-slate-600">{t("personalDataRemoved", { date: fmtDate(s.personalDataRemovedAt, locale) })}</p>
                </>
              ) : (
                <>
                  <Row label={ts("recipientName")}>{s.recipientName}</Row>
                  <Row label={ts("recipientPhone")}><Tel phone={s.recipientPhone} /></Row>
                  {s.backupPhone && !backupForm && <Row label={ts("backupPhone")}><Tel phone={s.backupPhone} /></Row>}
                  <Row label={ts("address")}>{[s.recipientAddress, s.recipientLocality].filter(Boolean).join(", ")}</Row>
                </>
              )}
              <Row label={ts("zone")}>{s.zone && zoneName(s.zone, locale)}</Row>
              <Row label={ts("desiredDate")}>{s.desiredDate && fmtDayShort(s.desiredDate, locale)}</Row>
              {s.recipientNote && <Row label={ts("recipientNote")}>{s.recipientNote}</Row>}
              {s.changes[0] && <Row label={t("recipientChanged")}>{recipientFields(s.changes).map((f) => tk(`noted.${f}`)).join(", ")} · {fmtDateTime(s.changes[0].createdAt, locale)}</Row>}
            </dl>
            {backupForm && (
              <PortalForm action={saveBackupPhone} phone={phone} className="border-t border-slate-100 py-4">
                <input type="hidden" name="id" value={s.id} />
                <label htmlFor="backupPhone" className="ui-label">{ts("backupPhone")}</label>
                <div className="flex gap-2">
                  <Input key={s.backupPhone} id="backupPhone" name="backupPhone" type="tel" inputMode="tel" maxLength={40} autoComplete="off" placeholder="+373 69 123 456" defaultValue={s.backupPhone ?? ""} className="min-w-0 flex-1" />
                  <SubmitButton variant="secondary">{tc("save")}</SubmitButton>
                </div>
                <p className={cx("ui-hint", askBackup && "!text-sm !text-amber-800")}>{askBackup ? t("backupAsk") : t("backupHint")}</p>
              </PortalForm>
            )}
          </Card>
          <Card flush title={ts("parcel")}>
            <dl className="pt-dl">
              <Row label={ts("type")}>{s.type === "PARCEL" ? ts("typeParcel") : ts("typeDocuments")}</Row>
              <Row label={ts("weightKg")}>{s.weightGrams ? formatKg(s.weightGrams) : null}</Row>
              <Row label={ts("pieces")}>{s.pieces}</Row>
              {s.contents && <Row label={ts("contents")}>{s.contents}</Row>}
              {(s.externalNumber ?? s.externalRef) && <Row label={t("shopOrderLabel")}>{s.externalNumber ?? s.externalRef}</Row>}
              <Row label={t("pickupAddress")}>{s.senderAddress ?? client.address}</Row>
              {s.source !== "MANUAL" && s.notes && <Row label={t("courierNotes")}>{s.notes}</Row>}
            </dl>
          </Card>
        </div>

        <div className="space-y-8">
          {delivery && (
            <Card flush title={t(done ? "proof" : "returnProof")}>
              <dl className="pt-dl">
                <Row label={ts("receivedBy")}>{delivery.receivedBy}</Row>
                <Row label={tst(s.status)}>{fmtDateTime(delivery.createdAt, locale)}</Row>
              </dl>
              {files.length > 0 && (
                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                  {files.map(([kind, path]) => (
                    <a key={kind} href={`/api/files/${path}`} target="_blank" rel="noreferrer" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/api/files/${path}`} alt={ts(kind)} className={cx("h-36 w-full rounded-lg ring-1 ring-slate-200", kind === "photo" ? "object-cover" : "bg-white object-contain")} />
                      <span className="mt-1 block text-xs text-slate-500">{ts(kind)}</span>
                    </a>
                  ))}
                </div>
              )}
            </Card>
          )}

          <Card flush title={t("money")}>
            <dl className="pt-dl">
              <Row label={ts("codAmount")}>{s.codAmount ? formatMDL(s.codAmount) : null}</Row>
              {paid > 0 && <Row label={ta("collected")}>{formatMDL(paid)}</Row>}
              <Row label={ts("fee")}>
                {s.zoneId || s.feeOverridden ? (
                  <>{fee < s.deliveryFee && <s className="mr-1.5 text-slate-400">{formatMDL(s.deliveryFee)}</s>}{formatMDL(fee)}</>
                ) : t("feeLater")}
              </Row>
              <Row label={ts("feeMode")}>{tc(`feeMode.${s.feeMode}`)}</Row>
              {!!effect?.commission && <Row label={ta("commission")}>{formatMDL(effect.commission)}</Row>}
              {!!effect?.balance && <Row sum label={t(effect.balance > 0 ? "toBalance" : "fromBalance")}>{formatMDL(Math.abs(effect.balance))}</Row>}
              {!!effect?.invoice && <Row sum label={t("toInvoice")}>{formatMDL(effect.invoice)}</Row>}
            </dl>
          </Card>

          <Card title={ts("history")}>
            <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-0.5 before:rounded-full before:bg-slate-100">
              {s.events.map((e, i) => (
                <li key={e.id} className="relative flex gap-3.5 text-sm">
                  <span className={cx("relative z-10 mt-0.5 h-4 w-4 shrink-0 rounded-full ring-4 ring-white", i === 0 ? STATUS_DOT[e.toStatus] : "border-[3px] border-slate-300 bg-white")} aria-hidden />
                  <div className="min-w-0">
                    <div className={i === 0 ? "font-semibold text-slate-900" : "text-slate-700"}>{tst(e.toStatus)}{e.reason && <span className="font-normal text-slate-500"> · {tr(e.reason)}</span>}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{fmtDateTime(e.createdAt, locale)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
