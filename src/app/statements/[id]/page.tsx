import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/Logo";
import { PrintButton } from "@/components/PrintButton";
import { BackLink, cx } from "@/components/ui";
import { summarize } from "@/lib/accounts";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { loadAccounts, type StatementData } from "@/lib/clientAccounts";
import { fmtDate, fmtMonth, monthBounds } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";
import { statementNumber } from "@/lib/statements";

const money = (bani: number) => formatMDL(bani, { fixed: true });
const signed = (bani: number) => (bani ? `${bani < 0 ? "−" : "+"}${money(Math.abs(bani))}` : money(0));
const NUM = "whitespace-nowrap py-1.5 pl-3 text-right tabular-nums";
/** On a phone the date goes under the entry and the balance under the amount; wider screens and paper have four columns. */
const PHONE = "block sm:hidden print:hidden";
const WIDE = "hidden sm:table-cell print:table-cell";

async function load(id: string) {
  const user = await requireUser();
  const st = await db.statement.findUnique({ where: { id }, include: { client: { select: { id: true, name: true, feeMode: true } } } });
  if (!st) notFound();
  const office = OFFICE_ROLES.includes(user.role);
  if (!office && !(user.role === "CLIENT" && user.clientId === st.clientId)) redirect("/forbidden");
  return { st, office };
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { st } = await load((await params).id);
  const t = await getTranslations("statement");
  return { title: t("title", { number: statementNumber(st) }) };
}

/** One client's monthly statement, numbered, ready to print or save as PDF. Its totals are the ones the month closed with. */
export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { st, office } = await load((await params).id);
  const t = await getTranslations("statement");
  const ta = await getTranslations("account");
  const locale = await getLocale();
  const { summary: s } = st.data as unknown as StatementData;
  const [account] = await loadAccounts({ id: st.clientId });
  const { start, end } = monthBounds(st.month);
  const lines = account ? summarize(account.ledger, start, end).lines : [];
  const number = statementNumber(st);
  const invoiced = st.client.feeMode === "INVOICE" || st.invoice !== 0;

  const describe = (l: (typeof lines)[number]): { title: string; detail?: string } => {
    switch (l.kind) {
      case "order": return {
        title: l.order.trackingNo,
        detail: [l.order.status === "RETURNED" && ta("returned"), l.effect.invoice > 0 && `${ta("onInvoice")} ${money(l.effect.invoice)}`].filter(Boolean).join(" · ") || undefined,
      };
      case "fix": return { title: t("fix", { tracking: l.order.trackingNo }), detail: l.invoice ? t("fixInvoice", { amount: signed(l.invoice) }) : undefined };
      case "payout": return { title: l.payout.reversalOfId ? ta("cancellation") : t("payout"), detail: ta(`methods.${l.payout.method}`) };
      case "entry": return {
        title: l.entry.reversalOfId ? ta(l.entry.kind === "RECEIPT" ? "receiptCancelled" : "compensationCancelled") : t(l.entry.kind === "RECEIPT" ? "receipt" : "compensation"),
        detail: l.entry.shipment?.trackingNo ?? (l.entry.method ? ta(`receiptMethods.${l.entry.method}`) : undefined),
      };
    }
  };

  // Fees kept from the money collected: whatever makes the month add up (fees on the invoice are not in the balance).
  const kept = s.opening + s.collected + s.corrections - s.reimbursed + s.receipts + s.compensations - s.closing;
  const rows: [string, number, boolean?][] = [
    [t("opening"), s.opening, true],
    [t("collected"), s.collected],
    ...(kept ? [[t("fees"), -kept] as [string, number]] : []),
    ...(s.reimbursed ? [[t("paidToYou"), -s.reimbursed] as [string, number]] : []),
    ...(s.receipts ? [[t("receipts"), s.receipts] as [string, number]] : []),
    ...(s.compensations ? [[t("compensations"), s.compensations] as [string, number]] : []),
    ...(s.corrections ? [[t("corrections"), s.corrections] as [string, number]] : []),
  ];

  return (
    <div className="min-h-dvh bg-slate-100 pb-10 print:min-h-0 print:bg-white print:pb-0">
      <style>{`@page { size: A4; margin: 14mm; }`}</style>
      <div className="no-print sticky top-0 z-10 mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-900/10 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <BackLink href={office ? `/clients/${st.clientId}/account?m=${st.month}` : `/portal/account?m=${st.month}`} className="">{t("back")}</BackLink>
        <span className="flex-1" />
        <PrintButton label={t("print")} />
      </div>

      <article className="mx-auto max-w-[210mm] bg-white px-4 py-6 text-[10pt] leading-snug text-slate-900 shadow-card ring-1 ring-slate-900/5 sm:px-[14mm] sm:py-[12mm] print:max-w-none print:p-0 print:shadow-none print:ring-0">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b-2 border-slate-900 pb-3">
          <div className="flex items-center gap-2.5">
            <LogoMark size={30} className="h-8 w-8" />
            <div>
              <div className="text-[13pt] font-bold tracking-tight">CN Deliveries</div>
              <div className="text-[8.5pt] text-slate-600">{[process.env.COMPANY_PHONE, "cn-deliveries.com"].filter(Boolean).join(" · ")}</div>
            </div>
          </div>
          <div className="sm:text-right print:text-right">
            <h1 className="text-[14pt] font-bold tracking-tight">{t("title", { number })}</h1>
            <div className="text-[9pt] text-slate-600 first-letter:uppercase">{fmtMonth(st.month, locale)}</div>
          </div>
        </header>

        <section className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-4 sm:gap-6">
          <div>
            <div className="text-[8pt] font-semibold uppercase tracking-wide text-slate-500">{t("client")}</div>
            <div className="text-[11pt] font-semibold">{st.client.name}</div>
          </div>
          <div className="text-right text-[9pt] text-slate-600">
            <div>{t("closedOn", { date: fmtDate(st.closedAt) })}</div>
            {invoiced && <div className={cx("mt-1 font-semibold", st.paidAt ? "text-emerald-700" : "text-slate-900")}>{st.paidAt ? t("paidOn", { date: fmtDate(st.paidAt) }) : st.invoice > 0 ? t("unpaid") : null}</div>}
          </div>
        </section>

        <section className="mt-5 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          <table className="w-full">
            <tbody className="divide-y divide-slate-200">
              {rows.map(([label, value, plain]) => (
                <tr key={label}><td className="py-1.5 text-slate-700">{label}</td><td className={NUM}>{plain ? money(value) : signed(value)}</td></tr>
              ))}
              <tr className="border-t-2 border-slate-900 font-bold"><td className="py-1.5">{s.closing < 0 ? t("closingOwed") : t("closing")}</td><td className={NUM}>{money(Math.abs(s.closing))}</td></tr>
            </tbody>
          </table>
          {invoiced && (
            <div className="self-start rounded-lg border border-slate-300 p-3">
              <div className="text-[8pt] font-semibold uppercase tracking-wide text-slate-500">{t("invoiceTitle")}</div>
              <div className="mt-1 text-[16pt] font-bold tabular-nums">{money(Math.abs(st.invoice))}</div>
              <p className="mt-1 text-[9pt] text-slate-600">{st.invoice >= 0 ? t("invoiceHint", { count: s.invoiceOrders }) : t("invoiceCredit")}</p>
            </div>
          )}
        </section>

        <table className="mt-6 w-full">
          <thead>
            <tr className="border-b border-slate-900 text-left text-[8pt] font-semibold uppercase tracking-wide text-slate-500">
              <th className={cx("py-1.5 pr-3 font-semibold", WIDE)}>{ta("date")}</th>
              <th className="py-1.5 pr-3 font-semibold">{ta("entry")}</th>
              <th className="py-1.5 pl-3 text-right font-semibold">{t("change")}<span className={PHONE}>{ta("balance")}</span></th>
              <th className={cx("py-1.5 pl-3 text-right font-semibold", WIDE)}>{ta("balance")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {lines.map((l) => {
              const d = describe(l);
              return (
                <tr key={l.id} className="break-inside-avoid">
                  <td className={cx("whitespace-nowrap py-1.5 pr-3 tabular-nums text-slate-600", WIDE)}>{fmtDate(l.at)}</td>
                  <td className="py-1.5 pr-3">
                    <span className="font-medium">{d.title}</span>{d.detail && <span className="text-slate-500"> · {d.detail}</span>}
                    <span className={cx(PHONE, "tabular-nums text-slate-500")}>{fmtDate(l.at)}</span>
                  </td>
                  <td className={cx(NUM, "align-top")}>{signed(l.change)}<span className={cx(PHONE, "text-slate-500")}>{money(l.balance)}</span></td>
                  <td className={cx(NUM, "font-medium", WIDE)}>{money(l.balance)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-6 text-[8.5pt] text-slate-500">{t("footer")}</p>
      </article>
    </div>
  );
}
