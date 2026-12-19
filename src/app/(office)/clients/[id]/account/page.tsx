import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Building2, ChevronLeft, ChevronRight, Package } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { SubmitButton } from "@/components/SubmitButton";
import { BackLink, Badge, Card, Field, Input, LinkButton, PageHeader, Select, Table, Td, Th, Tracking, colMDL, cx } from "@/components/ui";
import { Stat } from "@/components/office/Stat";
import { cancelPayoutAction, recordPayoutAction } from "@/app/actions/accounts";
import { formatPercent, summarize } from "@/lib/accounts";
import { loadAccounts, type ClientAccount } from "@/lib/clientAccounts";
import { fmtDateTime, fmtMonth, isMonth, monthBounds, shiftMonth, todayMD } from "@/lib/dates";
import { db } from "@/lib/db";
import { baniToInput, formatMDL } from "@/lib/money";
import { VOLUME_ORDERS } from "@/lib/pricing";
import { zoneName } from "@/lib/zones";

type Payout = Extract<ClientAccount["ledger"][number], { kind: "payout" }>["payout"];

const NUM = "whitespace-nowrap text-right tabular-nums";
const FOOT = "border-t border-slate-200 bg-slate-50/70 font-semibold";
const NONE = <span className="text-slate-400">—</span>;
const money = (bani: number) => formatMDL(bani, { fixed: true });
/** "MD24 AG00 0225 1000 1310 4168", easier to read out and check. */
const groupIban = (iban: string) => iban.replace(/(.{4})(?=.)/g, "$1 ");

/** One client's account: what we owe them now, each month's orders and reimbursements, and what to invoice. */
export default async function ClientAccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  await requireUser(OFFICE_ROLES);
  const { id } = await params;
  const { m } = await searchParams;
  const t = await getTranslations("account");
  const tl = await getTranslations("clients");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const [[account], volumeZones, bank] = await Promise.all([
    loadAccounts({ id }),
    db.zone.findMany({ where: { volumePrice: { not: null } }, orderBy: { sortOrder: "asc" } }),
    db.client.findUnique({ where: { id }, select: { iban: true } }),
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
      <BackLink href="/clients">{tl("back")}</BackLink>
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
        <Stat label={balance < 0 ? t("owesUs") : t("owed")} value={colMDL(Math.abs(balance))} hint={t("now")} />
        <Stat label={t("collected")} value={colMDL(s.collected)} hint={monthName} />
        <Stat label={t("reimbursed")} value={colMDL(s.reimbursed)} hint={monthName} />
        {client.feeMode === "INVOICE" || s.invoice > 0 ? (
          <Stat label={t("toInvoice")} value={colMDL(s.invoice)} hint={t("invoiceOrders", { count: s.invoiceOrders, month: monthName })} />
        ) : (
          <Stat label={t("deducted")} value={colMDL(fees)} hint={monthName} />
        )}
      </div>

      <Card
        title={t("record")}
        className="mt-6"
        actions={
          balance > 0 &&
          (bank?.iban ? (
            <span className="flex items-center gap-1">
              <span className="text-xs font-medium text-slate-600">IBAN</span>
              <span className="font-mono text-sm text-slate-900">{groupIban(bank.iban)}</span>
              <CopyButton value={bank.iban} />
            </span>
          ) : (
            <Link href={`/clients/${client.id}`} className="text-sm text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline">{t("noIban")}</Link>
          ))
        }
      >
        {balance > 0 ? (
          <ActionForm action={recordPayoutAction} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[10rem_14rem_1fr_auto]">
            <input type="hidden" name="clientId" value={client.id} />
            <input type="hidden" name="expected" value={balance} />
            {/* Keyed by the balance so the fields start over after a save: the whole balance, which is what is usually paid out. */}
            <Field label={t("amount")}><Input key={balance} name="amount" inputMode="decimal" autoComplete="off" required defaultValue={baniToInput(balance)} className="w-full tabular-nums" /></Field>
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
          <p className="text-sm text-slate-600">{t("nothingOwed")}</p>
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
          {s.lines.length === 0 && <tr><Td colSpan={7} className="py-8 text-center text-slate-600">{t("empty", { month: monthName })}</Td></tr>}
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
                  <Td className={NUM}>{l.effect.collected ? money(l.effect.collected) : NONE}</Td>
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
                  <Td className={cx(NUM, "font-medium text-slate-900", l.payout.reversal && "line-through opacity-60")}>{l.payout.amount > 0 ? "−" : "+"}{money(Math.abs(l.payout.amount))}</Td>
                </>
              )}
              <Td className={cx(NUM, "font-semibold text-slate-900")}>{money(l.balance)}</Td>
            </tr>
          ))}
          <tr>
            <Td colSpan={6} className="text-slate-600">{t("opening")}</Td>
            <Td className={cx(NUM, "text-slate-600")}>{money(s.opening)}</Td>
          </tr>
        </tbody>
        <tfoot>
          <tr className={FOOT}>
            <Td colSpan={2}>{t("total", { month: monthName })}</Td>
            <Td className={NUM}>{colMDL(s.collected)}</Td>
            <Td className={NUM}>{colMDL(s.deliveryFees)}</Td>
            <Td className={NUM}>{colMDL(s.commission)}</Td>
            <Td className={NUM}>{colMDL(s.reimbursed)}</Td>
            <Td className={NUM}>{money(s.closing)}</Td>
          </tr>
        </tfoot>
      </Table>
    </>
  );
}

/** A fee taken from the balance shows with a minus; one that goes on the invoice does not. A lowered fee shows the normal one crossed out. */
function Fee({ value, normal = value, invoiced }: { value: number; normal?: number; invoiced: boolean }) {
  if (!value) return NONE;
  return <>{normal > value && <s className="mr-1.5 text-slate-500">{money(normal)}</s>}{!invoiced && "−"}{money(value)}</>;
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
