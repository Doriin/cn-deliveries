import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Building2, ChevronLeft, ChevronRight, FileText, Lock, Package } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { CopyButton } from "@/components/CopyButton";
import { SubmitButton } from "@/components/SubmitButton";
import { BackLink, Badge, Card, Field, Input, LinkButton, PageHeader, Select, Table, Td, Th, Tracking, colMDL, cx } from "@/components/ui";
import { Stat } from "@/components/office/Stat";
import { cancelEntryAction, cancelPayoutAction, recordReceiptAction, statementPaidAction } from "@/app/actions/accounts";
import { PayoutForm } from "@/components/office/PayoutForm";
import { formatPercent, summarize } from "@/lib/accounts";
import { lastClosedMonth, loadAccounts, type ClientAccount } from "@/lib/clientAccounts";
import { fmtDate, fmtDateTime, fmtMonth, isMonth, monthBounds, shiftMonth, todayMD } from "@/lib/dates";
import { baniToInput, formatMDL } from "@/lib/money";
import { statementNumber } from "@/lib/statements";
import { db } from "@/lib/db";
import { VOLUME_ORDERS } from "@/lib/pricing";
import { zoneName } from "@/lib/zones";

type Payout = Extract<ClientAccount["ledger"][number], { kind: "payout" }>["payout"];
type Entry = Extract<ClientAccount["ledger"][number], { kind: "entry" }>["entry"];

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
  const [[account], volumeZones, bank, statements, lastClosed] = await Promise.all([
    loadAccounts({ id }),
    db.zone.findMany({ where: { volumePrice: { not: null } }, orderBy: { sortOrder: "asc" } }),
    db.client.findUnique({ where: { id }, select: { iban: true } }),
    db.statement.findMany({ where: { clientId: id }, orderBy: { month: "desc" }, take: 12, select: { id: true, month: true, year: true, seq: true, invoice: true, paidAt: true } }),
    lastClosedMonth(),
  ]);
  if (!account) notFound();
  const { client, ledger, balance, pending, payable } = account;

  const thisMonth = todayMD().slice(0, 7);
  const month = isMonth(m) && m < thisMonth ? m : thisMonth;
  const { start, end } = monthBounds(month);
  const s = summarize(ledger, start, end);
  const fees = s.deliveryFees + s.commission;
  const monthName = fmtMonth(month, locale);
  const volume = { zones: volumeZones.map((z) => zoneName(z, locale)).join(" + "), count: s.volumeOrders, from: VOLUME_ORDERS, amount: formatMDL(s.discount) };
  const here = `/clients/${client.id}/account`;
  const closedMonth = lastClosed !== null && month <= lastClosed;
  const statement = statements.find((x) => x.month === month);
  const moves = s.receipts + s.compensations + s.corrections - s.reimbursed;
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
        {closedMonth && (
          <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            {statement ? <Link href={`/statements/${statement.id}`} className="font-medium text-brand-700 hover:underline">{t("closedWith", { number: statementNumber(statement) })}</Link> : t("closedEmpty")}
          </span>
        )}
        {volumeZones.length > 0 && (
          <p className="text-sm text-slate-600">{t(s.volumeOrders < VOLUME_ORDERS ? "volumeToGo" : s.discount > 0 ? "volumeApplied" : "volumeOwnPrice", volume)}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={balance < 0 ? t("owesUs") : t("owed")} value={colMDL(Math.abs(balance))} hint={pending > 0 ? t("pendingHint", { amount: formatMDL(pending) }) : t("now")} />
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
          payable > 0 &&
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
        {payable > 0 ? (
          <>
            <PayoutForm key={payable} clientId={client.id} name={client.name} iban={bank?.iban ? groupIban(bank.iban) : null} payable={payable} />
            {pending > 0 && <p className="mt-3 text-sm text-slate-600">{t("pending", { amount: formatMDL(pending) })}</p>}
          </>
        ) : (
          <p className="text-sm text-slate-600">{t(balance > 0 && pending > 0 ? "pending" : "nothingOwed", { amount: formatMDL(pending) })}</p>
        )}
      </Card>

      {/* Mostly needed when the client owes us; otherwise it stays folded away. */}
      {balance < 0 ? (
        <Card title={t("receiptTitle")} className="mt-4" actions={<span className="text-sm font-medium text-red-700">{t("owesUsHint", { amount: formatMDL(-balance) })}</span>}>
          <ReceiptForm clientId={client.id} owed={-balance} />
        </Card>
      ) : (
        <details className="group mt-3">
          <summary className="inline-flex cursor-pointer list-none text-sm font-medium text-brand-700 hover:underline group-open:mb-3 [&::-webkit-details-marker]:hidden">{t("receiptTitle")}</summary>
          <Card><ReceiptForm clientId={client.id} owed={0} /></Card>
        </details>
      )}

      {statements.length > 0 && (
        <Card title={t("statements")} className="mt-4" flush>
          <ul className="divide-y divide-slate-100">
            {statements.map((st) => (
              <li key={st.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <FileText className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                <Link href={`/statements/${st.id}`} className="min-w-28 font-medium text-brand-700 hover:underline">{statementNumber(st)}</Link>
                <span className="flex-1 text-sm text-slate-600 first-letter:uppercase">{fmtMonth(st.month, locale)}</span>
                {st.invoice !== 0 && (
                  <>
                    <span className="text-sm tabular-nums text-slate-900">{st.invoice > 0 ? t("invoiceDue", { amount: formatMDL(st.invoice) }) : t("invoiceCredit", { amount: formatMDL(-st.invoice) })}</span>
                    {st.invoice > 0 && (
                      <ActionForm action={statementPaidAction} className="contents">
                        <input type="hidden" name="id" value={st.id} />
                        <input type="hidden" name="paid" value={st.paidAt ? "0" : "1"} />
                        {st.paidAt ? (
                          <span className="inline-flex items-center gap-2 text-sm">
                            <Badge className="bg-emerald-50 text-emerald-800">{t("paidOn", { date: fmtDate(st.paidAt) })}</Badge>
                            <SubmitButton variant="ghost" size="sm">{t("unmarkPaid")}</SubmitButton>
                          </span>
                        ) : (
                          <SubmitButton variant="secondary" size="sm">{t("markPaid")}</SubmitButton>
                        )}
                      </ActionForm>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Table className="mt-6">
        <thead>
          <tr>
            <Th>{t("date")}</Th><Th>{t("entry")}</Th><Th className="text-right">{t("collected")}</Th><Th className="text-right">{t("deliveryFee")}</Th>
            <Th className="text-right">{t("commission")}</Th><Th className="text-right">{t("moves")}</Th><Th className="text-right">{t("balance")}</Th>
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
              ) : l.kind === "fix" ? (
                <>
                  <Td>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-slate-900">{t("fix")}</span>
                      <Link href={`/shipments/${l.order.id}`} className="text-brand-700 hover:underline"><Tracking>{l.order.trackingNo}</Tracking></Link>
                      {l.invoice !== 0 && <Badge className="bg-brand-50 text-brand-800">{t("fixInvoice", { amount: signed(l.invoice) })}</Badge>}
                    </div>
                    <div className="text-[13px] text-slate-500">{t("fixHint")}</div>
                  </Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={cx(NUM, "font-medium text-slate-900")}>{l.change ? signed(l.change) : NONE}</Td>
                </>
              ) : (
                <>
                  <Td>{l.kind === "payout" ? <PayoutEntry payout={l.payout} /> : <EntryLine entry={l.entry} closed={closedMonth} />}</Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={NUM}>{NONE}</Td>
                  <Td className={cx(NUM, "font-medium text-slate-900", (l.kind === "payout" ? l.payout.reversal : l.entry.reversedBy) && "line-through opacity-60")}>{signed(l.change)}</Td>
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
            <Td className={NUM}>{moves ? signed(moves) : NONE}</Td>
            <Td className={NUM}>{money(s.closing)}</Td>
          </tr>
        </tfoot>
      </Table>
    </>
  );
}

/** Money the client paid us: by default what they owe. */
async function ReceiptForm({ clientId, owed }: { clientId: string; owed: number }) {
  const t = await getTranslations("account");
  return (
    <>
      <ActionForm key={owed} action={recordReceiptAction} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[10rem_14rem_1fr_auto]">
        <input type="hidden" name="clientId" value={clientId} />
        <Field label={t("amount")}><Input name="amount" inputMode="decimal" autoComplete="off" required defaultValue={owed > 0 ? baniToInput(owed) : ""} className="w-full tabular-nums" /></Field>
        <Field label={t("method")}>
          <Select name="method" defaultValue="TRANSFER">
            <option value="TRANSFER">{t("receiptMethods.TRANSFER")}</option>
            <option value="CASH">{t("receiptMethods.CASH")}</option>
          </Select>
        </Field>
        <Field label={t("note")}><Input name="note" autoComplete="off" maxLength={500} /></Field>
        <SubmitButton variant="secondary">{t("receiptButton")}</SubmitButton>
      </ActionForm>
      <p className="mt-3 text-sm text-slate-600">{t("receiptHint")}</p>
    </>
  );
}

const signed = (bani: number) => `${bani < 0 ? "−" : "+"}${money(Math.abs(bani))}`;

/** A payment received from the client or a compensation, with a way to cancel it while its month is open. */
async function EntryLine({ entry: e, closed }: { entry: Entry; closed: boolean }) {
  const t = await getTranslations("account");
  if (e.reversalOfId) {
    return (
      <>
        <div className="font-medium text-slate-900">{t(e.kind === "RECEIPT" ? "receiptCancelled" : "compensationCancelled")}</div>
        <div className="text-[13px] text-slate-500">{[e.recordedBy?.name, e.note].filter(Boolean).join(" · ")}</div>
      </>
    );
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx("font-medium text-slate-900", e.reversedBy && "line-through opacity-60")}>{t(e.kind === "RECEIPT" ? "receipt" : "compensation")}</span>
        {e.shipment && <Link href={`/shipments/${e.shipment.id}`} className="text-brand-700 hover:underline"><Tracking>{e.shipment.trackingNo}</Tracking></Link>}
        {e.reversedBy && <Badge className="bg-slate-100 text-slate-600">{t("cancelled")}</Badge>}
      </div>
      <div className="text-[13px] text-slate-500">{[e.method && t(`receiptMethods.${e.method}`), e.recordedBy?.name, e.note].filter(Boolean).join(" · ")}</div>
      {!e.reversedBy && !closed && (
        <details className="mt-1">
          <summary className="inline-flex cursor-pointer list-none text-xs font-medium text-brand-700 hover:underline [&::-webkit-details-marker]:hidden">{t("cancel")}</summary>
          <ActionForm action={cancelEntryAction} className="mt-2 grid max-w-sm gap-3 rounded-xl bg-slate-50 p-3">
            <input type="hidden" name="entryId" value={e.id} />
            <Field label={t("cancelReason")}><Input name="reason" required autoComplete="off" /></Field>
            <SubmitButton variant="danger" size="sm">{t("cancelButton")}</SubmitButton>
          </ActionForm>
        </details>
      )}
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
