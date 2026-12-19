import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Stat } from "@/components/office/Stat";
import { PageHeader } from "@/components/ui";
import { formatPercent, summarize } from "@/lib/accounts";
import { requireClient } from "@/lib/auth";
import { loadAccounts } from "@/lib/clientAccounts";
import { fmtDateTime, fmtMonth, isMonth, monthBounds, shiftMonth, todayMD } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";
import { VOLUME_ORDERS } from "@/lib/pricing";
import { zoneName } from "@/lib/zones";
import { withoutCancelled } from "./clientLedger";
import { Statement, type StatementRow } from "./Statement";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal");
  return { title: t("nav.account") };
}

/** The client's own account, to read only: what they are owed, and each month's orders and payments. */
export default async function PortalAccountPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { client } = await requireClient();
  const { m } = await searchParams;
  const t = await getTranslations("portal");
  const ta = await getTranslations("account");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const [[account], volumeZones] = await Promise.all([
    loadAccounts({ id: client.id }),
    db.zone.findMany({ where: { volumePrice: { not: null } }, orderBy: { sortOrder: "asc" }, include: { clientPrices: { where: { clientId: client.id } } } }),
  ]);
  const { balance, pending } = account!;
  const ledger = withoutCancelled(account!.ledger);

  const thisMonth = todayMD().slice(0, 7);
  const month = isMonth(m) && m < thisMonth ? m : thisMonth;
  const past = month < thisMonth;
  const { start, end } = monthBounds(month);
  const s = summarize(ledger, start, end);
  const monthName = fmtMonth(month, locale);
  // The volume price is worth showing only when it is lower than what the client pays already.
  const volumeSaves = s.discount > 0 || volumeZones.some((z) => (z.clientPrices[0]?.price ?? z.basePrice) > z.volumePrice!);
  const volume = { zones: volumeZones.map((z) => zoneName(z, locale)).join(" + "), count: s.volumeOrders, from: VOLUME_ORDERS, amount: formatMDL(s.discount) };
  const step = "grid h-9 w-9 place-items-center rounded-lg text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900";

  const rows = s.lines.toReversed().map((l): StatementRow => {
    const line = { id: l.id, at: fmtDateTime(l.at, locale), change: l.change, balance: l.balance };
    if (l.kind === "payout") return { ...line, title: t("payout"), detail: t(`methods.${l.payout.method}`) };
    const { order, effect } = l;
    return {
      ...line,
      title: order.trackingNo,
      detail: order.recipientName,
      order: { href: `/portal/orders/${order.id}`, returned: order.status === "RETURNED", collected: effect.collected, listFee: order.deliveryFee, fee: effect.deliveryFee, commission: effect.commission, invoice: effect.invoice },
    };
  });

  return (
    <>
      <PageHeader title={t("nav.account")} subtitle={ta("terms", { mode: tc(`feeMode.${client.feeMode}`), percent: formatPercent(client.codFeeBps) })} />

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <nav className="-ml-2 flex items-center gap-1" aria-label={ta("month")}>
          <Link href={`/portal/account?m=${shiftMonth(month, -1)}`} aria-label={ta("prevMonth")} className={step}><ChevronLeft className="h-4 w-4" aria-hidden /></Link>
          <span className="min-w-36 text-center text-sm font-semibold text-slate-900 first-letter:uppercase">{monthName}</span>
          {month < thisMonth && <Link href={`/portal/account?m=${shiftMonth(month, 1)}`} aria-label={ta("nextMonth")} className={step}><ChevronRight className="h-4 w-4" aria-hidden /></Link>}
        </nav>
        {volumeZones.length > 0 && volumeSaves && (
          <p className="text-sm text-slate-600">{s.volumeOrders < VOLUME_ORDERS ? ta("volumeToGo", volume) : s.discount > 0 ? ta("volumeApplied", volume) : t("volumeOwnPrice", volume)}</p>
        )}
      </div>

      <div className="pt-stats grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
        {/* A past month shows what it closed with, like the last line of its statement. */}
        <div className="col-span-2 lg:col-span-1">
          {past ? (
            <Stat label={s.closing < 0 ? t("toPay") : t("toReceive")} value={formatMDL(Math.abs(s.closing))} hint={t("monthEnd")} />
          ) : (
            <Stat label={balance < 0 ? t("toPay") : t("toReceive")} value={formatMDL(Math.abs(balance))} hint={pending > 0 ? ta("pendingHint", { amount: formatMDL(pending) }) : ta("now")} />
          )}
        </div>
        <Stat label={t("collected")} value={formatMDL(s.collected)} hint={monthName} />
        <Stat label={t("received")} value={formatMDL(s.reimbursed)} hint={monthName} />
        {client.feeMode === "INVOICE" || s.invoice > 0 ? (
          <Stat label={t("invoice")} value={formatMDL(s.invoice)} hint={ta("invoiceOrders", { count: s.invoiceOrders, month: monthName })} />
        ) : (
          <Stat label={ta("deducted")} value={formatMDL(s.deliveryFees + s.commission)} hint={monthName} />
        )}
      </div>

      <Statement rows={rows} month={monthName} opening={s.opening} total={{ collected: s.collected, deliveryFees: s.deliveryFees, commission: s.commission, reimbursed: s.reimbursed, closing: s.closing }} />
    </>
  );
}
