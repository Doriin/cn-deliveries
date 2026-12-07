import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Building2, ChevronLeft, ChevronRight, Package } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Badge, Card, Field, Input, LinkButton, PageHeader, Select, Table, Td, Th, Tracking, cx } from "@/components/ui";
import { Stat } from "@/components/office/Stat";
import { cancelPayoutAction, recordPayoutAction } from "@/app/actions/accounts";
import { formatPercent, summarize } from "@/lib/accounts";
import { loadAccounts, type ClientAccount } from "@/lib/clientAccounts";
import { fmtDateTime, fmtMonth, isMonth, monthBounds, shiftMonth, todayMD } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";
import { VOLUME_ORDERS } from "@/lib/pricing";
import { zoneName } from "@/lib/zones";

type Payout = Extract<ClientAccount["ledger"][number], { kind: "payout" }>["payout"];

const NUM = "whitespace-nowrap text-right tabular-nums";
const FOOT = "border-t border-slate-200 bg-slate-50/70 font-semibold";
const NONE = <span className="text-slate-300">—</span>;

/** One client's account: what we owe them now, each month's orders and reimbursements, and what to invoice. */
export default async function ClientAccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  const { id } = await params;
  const { m } = await searchParams;
  const t = await getTranslations("account");
  const tl = await getTranslations("clients");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const [[account], volumeZones] = await Promise.all([
    loadAccounts({ id }),
    db.zone.findMany({ where: { volumePrice: { not: null } }, orderBy: { sortOrder: "asc" } }),
  ]);
  if (!account) notFound();
  const { client, ledger, balance } = account;

  const thisMonth = todayMD().slice(0, 7);
  const month = isMonth(m) && m < thisMonth ? m : thisMonth;
  const { start, end } = monthBounds(month);
  const s = summarize(ledger, start, end);
  const fees = s.deliveryFees + s.commission;
  const monthName = fmtMonth(month, locale);
  const volume = { zones: volumeZones.map((z) => zoneName(z, locale)).join(" + "), count: s.volumeOrders, from: VOLUME_ORDERS, amount: formatMDL(s.discount) };
  const here = `/clients/${client.id}/account`;
  const step = "grid h-9 w-9 place-items-center rounded-lg text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900";

  return (
    <>
      <Link href="/clients" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900"><ArrowLeft className="h-4 w-4" aria-hidden />{tl("back")}</Link>
      <PageHeader
        title={t("title", { name: client.name })}
        subtitle={t("terms", { mode: tc(`feeMode.${client.feeMode}`), percent: formatPercent(client.codFeeBps) })}
        actions={
          <>
            <LinkButton variant="secondary" href={`/shipments?client=${client.id}&status=ALL`}><Package className="h-4 w-4" aria-hidden />{tl("viewShipments")}</LinkButton>
            <LinkButton variant="secondary" href={`/clients/${client.id}`}><Building2 className="h-4 w-4" aria-hidden />{tl("details")}</LinkButton>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <nav className="flex items-center gap-1" aria-label={t("month")}>
          <Link href={`${here}?m=${shiftMonth(month, -1)}`} aria-label={t("prevMonth")} className={step}><ChevronLeft className="h-4 w-4" aria-hidden /></Link>
          <span className="min-w-36 text-center text-sm font-semibold text-slate-900 first-letter:uppercase">{monthName}</span>
          {month < thisMonth && <Link href={`${here}?m=${shiftMonth(month, 1)}`} aria-label={t("nextMonth")} className={step}><ChevronRight className="h-4 w-4" aria-hidden /></Link>}
        </nav>
        {volumeZones.length > 0 && (
          <p className="text-sm text-slate-600">{t(s.volumeOrders < VOLUME_ORDERS ? "volumeToGo" : s.discount > 0 ? "volumeApplied" : "volumeOwnPrice", volume)}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={balance < 0 ? t("owesUs") : t("owed")} value={formatMDL(Math.abs(balance))} hint={t("now")} />
        <Stat label={t("collected")} value={formatMDL(s.collected)} hint={monthName} />
        <Stat label={t("reimbursed")} value={formatMDL(s.reimbursed)} hint={monthName} />
        {client.feeMode === "INVOICE" || s.invoice > 0 ? (
          <Stat label={t("toInvoice")} value={formatMDL(s.invoice)} hint={t("invoiceOrders", { count: s.invoiceOrders, month: monthName })} />
        ) : (
          <Stat label={t("deducted")} value={formatMDL(fees)} hint={monthName} />
        )}
      </div>

      <Card title={t("record")} className="mt-6">
        {balance > 0 ? (
          <ActionForm action={recordPayoutAction} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[10rem_14rem_1fr_auto]">
            <input type="hidden" name="clientId" value={client.id} />
            <input type="hidden" name="expected" value={balance} />
            {/* Keyed by the balance so the fields empty after a save. */}
            <Field label={t("amount")}><Input key={balance} name="amount" inputMode="decimal" autoComplete="off" required className="w-full tabular-nums" /></Field>
            <Field label={t("method")}>
              <Select name="method" defaultValue="TRANSFER">
                <option value="TRANSFER">{t("methods.TRANSFER")}</option>
                <option value="CASH">{t("methods.CASH")}</option>
              </Select>
            </Field>
            <Field label={t("note")}><Input key={balance} name="note" autoComplete="off" /></Field>
            <SubmitButton>{t("recordButton")}</SubmitButton>
          </ActionForm>
        ) : (
          <p className="text-sm text-slate-500">{t("nothingOwed")}</p>
        )}
      </Card>

      <Table className="mt-6">
        <thead>
          <tr>
            <Th>{t("date")}</Th><Th>{t("entry")}</Th><Th className="text-right">{t("collected")}</Th><Th className="text-right">{t("deliveryFee")}</Th>
            <Th className="text-right">{t("commission")}</Th><Th className="text-right">{t("reimbursed")}</Th><Th className="text-right">{t("balance")}</Th>
          </tr>
        </thead>
        <tbody>
          {s.lines.length === 0 && <tr><Td colSpan={7} className="py-8 text-center text-slate-500">{t("empty", { month: monthName })}</Td></tr>}
          {s.lines.toReversed().map((l) => (
            <tr key={l.id}>
              <Td className="whitespace-nowrap text-[13px] tabular-nums text-slate-600">{fmtDateTime(l.at, locale)}</Td>
              {l.kind === "order" ? (
                <>
                  <Td>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link href={`/shipments/${l.order.id}`} className="text-brand-700 hover:underline"><Tracking>{l.order.trackingNo}</Tracking></Link>
                      {l.order.status === "RETURNED" && <Badge className="bg-stone-100 text-stone-700">{t("returned")}</Badge>}
                      {l.effect.invoice > 0 && <Badge className="bg-brand-50 text-brand-800">{t("onInvoice")}</Badge>}
                    </div>
                    <div className="text-[13px] text-slate-500">{l.order.recipientName}</div>
                  </Td>
                  <Td className={NUM}>{l.effect.collected ? formatMDL(l.effect.collected) : NONE}</Td>
                  <Td className={cx(NUM, "text-slate-600")}><Fee value={l.effect.deliveryFee} normal={l.order.deliveryFee} invoiced={l.effect.invoice > 0} /></Td>
                  <Td className={cx(NUM, "text-slate-600")}><Fee value={l.effect.commission} invoiced={l.effect.invoice > 0} /></Td>
                  <Td className={NUM}>{NONE}</Td>
                </>
              ) : (
                <>
                  <Td><PayoutEntry payout={l.payout} /></Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={cx(NUM, "font-medium text-slate-900", l.payout.reversal && "line-through opacity-60")}>{l.payout.amount > 0 ? "−" : "+"}{formatMDL(Math.abs(l.payout.amount))}</Td>
                </>
              )}
              <Td className={cx(NUM, "font-semibold text-slate-900")}>{formatMDL(l.balance)}</Td>
            </tr>
          ))}
          <tr>
            <Td colSpan={6} className="text-slate-500">{t("opening")}</Td>
            <Td className={cx(NUM, "text-slate-500")}>{formatMDL(s.opening)}</Td>
          </tr>
        </tbody>
        <tfoot>
          <tr className={FOOT}>
            <Td colSpan={2}>{t("total", { month: monthName })}</Td>
            <Td className={NUM}>{formatMDL(s.collected)}</Td>
            <Td className={NUM}>{formatMDL(s.deliveryFees)}</Td>
            <Td className={NUM}>{formatMDL(s.commission)}</Td>
            <Td className={NUM}>{formatMDL(s.reimbursed)}</Td>
            <Td className={NUM}>{formatMDL(s.closing)}</Td>
          </tr>
        </tfoot>
      </Table>
    </>
  );
}

/** A fee taken from the balance shows with a minus; one that goes on the invoice does not. A lowered fee shows the normal one crossed out. */
function Fee({ value, normal = value, invoiced }: { value: number; normal?: number; invoiced: boolean }) {
  if (!value) return NONE;
  return <>{normal > value && <s className="mr-1.5 text-slate-400">{formatMDL(normal)}</s>}{!invoiced && "−"}{formatMDL(value)}</>;
}

async function PayoutEntry({ payout: p }: { payout: Payout }) {
  const t = await getTranslations("account");
  if (p.reversalOfId) {
    return (
      <>
        <div className="font-medium text-slate-900">{t("cancellation")}</div>
        <div className="text-[13px] text-slate-500">{[p.recordedBy?.name, p.note].filter(Boolean).join(" · ")}</div>
      </>
    );
  }
  const office = p.amount - p.fromCash;
  const who = p.courier ? p.courier.name : t(`methods.${p.method}`);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx("font-medium text-slate-900", p.reversal && "line-through opacity-60")}>{t("reimbursement")}</span>
        {p.reversal && <Badge className="bg-slate-100 text-slate-600">{t("cancelled")}</Badge>}
      </div>
      <div className="text-[13px] text-slate-500">
        {[who, p.courier && office > 0 && t("fromOffice", { amount: formatMDL(office) }), !p.courier && p.recordedBy?.name, p.note].filter(Boolean).join(" · ")}
      </div>
      {!p.reversal && (
        <details className="mt-1">
          <summary className="inline-flex cursor-pointer list-none text-xs font-medium text-brand-700 hover:underline [&::-webkit-details-marker]:hidden">{t("cancel")}</summary>
          <ActionForm action={cancelPayoutAction} className="mt-2 grid max-w-sm gap-3 rounded-xl bg-slate-50 p-3">
            <input type="hidden" name="payoutId" value={p.id} />
            <p className="text-xs text-slate-600">{p.courier && p.fromCash > 0 ? t("cancelHelpCourier", { name: p.courier.name, amount: formatMDL(p.fromCash) }) : t("cancelHelp")}</p>
            <Field label={t("cancelReason")}><Input name="reason" required autoComplete="off" /></Field>
            <SubmitButton variant="danger" size="sm">{t("cancelButton")}</SubmitButton>
          </ActionForm>
        </details>
      )}
    </>
  );
}
