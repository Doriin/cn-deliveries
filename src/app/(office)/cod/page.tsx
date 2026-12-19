import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Banknote, CalendarCheck, CheckCircle2, HandCoins, Landmark, Truck, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { dayBounds, fmtDateTime, fmtMonth, isDay, todayMD } from "@/lib/dates";
import { Card, EmptyState, Input, PageHeader, Table, Td, Th, Tracking, colMDL, cx } from "@/components/ui";
import { AutoForm } from "@/components/office/AutoForm";
import { SectionTitle, Stat } from "@/components/office/Stat";
import { ReceiveCash } from "@/components/day/ReceiveCash";
import { codDue } from "@/lib/status";
import { summarize } from "@/lib/accounts";
import { cashHeld } from "@/lib/cash";
import { loadAccounts, loadBankChecks, nextMonthToClose } from "@/lib/clientAccounts";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { closeMonthAction } from "@/app/actions/accounts";
import { BankChecks } from "@/components/office/BankChecks";
import { formatMDL } from "@/lib/money";

const METHODS = ["CASH_RECEIPT", "CASH_NO_RECEIPT", "CARD", "TRANSFER"] as const;

const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const FOOT = "border-t border-slate-200 bg-slate-50/70 font-semibold";
const money = (bani: number) => formatMDL(bani, { fixed: true });
/** A sum taken off, in a column: "−12,00 MDL", or a dash. */
const minus = (bani: number) => (bani ? `−${money(bani)}` : "—");

export default async function CodPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireUser(OFFICE_ROLES);
  const sp = await searchParams;
  const t = await getTranslations("cod");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const today = todayMD();
  const from = isDay(sp.from) ? sp.from : today;
  const to = isDay(sp.to) ? sp.to : from;
  const range = { gte: dayBounds(from).start, lt: dayBounds(to).end };
  const presets = [
    { key: "today", from: today, to: today },
    { key: "yesterday", from: shiftDay(today, -1), to: shiftDay(today, -1) },
    { key: "last7", from: shiftDay(today, -6), to: today },
    { key: "month", from: `${today.slice(0, 8)}01`, to: today },
  ] as const;

  const payments = await db.codPayment.findMany({
    where: { collectedAt: range },
    include: { courier: { select: { name: true } }, shipment: { select: { id: true, trackingNo: true, client: { select: { name: true } } } } },
    orderBy: { collectedAt: "asc" },
  });

  // Courier × method totals: cash the courier must hand over vs. money that went straight to the bank.
  const byCourier = new Map<string, { name: string; totals: Record<string, number>; sum: number }>();
  for (const p of payments) {
    const key = p.courierId ?? "-";
    const row = byCourier.get(key) ?? { name: p.courier?.name ?? "—", totals: {}, sum: 0 };
    row.totals[p.method] = (row.totals[p.method] ?? 0) + p.amount;
    row.sum += p.amount;
    byCourier.set(key, row);
  }

  // Client accounts: what moved in this period, and what is owed now.
  const all = await loadAccounts();
  const toClose = await nextMonthToClose(all);
  const unpaid = await db.statement.aggregate({ where: { paidAt: null, invoice: { gt: 0 } }, _count: true, _sum: { invoice: true } });
  const accounts = all
    .map(({ client, ledger, balance, pending, payable }) => ({ id: client.id, name: client.name, balance, pending, payable, ...summarize(ledger, range.gte, range.lt) }))
    .filter((c) => c.lines.length > 0 || c.balance !== 0);
  const deducted = (c: (typeof accounts)[number]) => c.deliveryFees + c.commission - c.invoice;
  const sumOf = (pick: (c: (typeof accounts)[number]) => number) => accounts.reduce((a, c) => a + pick(c), 0);

  // Card and transfer money still to find in the bank, whatever the dates: it is not paid out until then.
  const bankChecks = await loadBankChecks();
  const pendingTotal = sumOf((c) => c.pending);

  // Cash currently held by couriers (not yet handed over to the office), regardless of the date filter.
  const held = [...(await cashHeld())].map(([courierId, h]) => ({ courierId, ...h }));
  const heldCouriers = await db.user.findMany({ where: { id: { in: held.map((h) => h.courierId) } }, select: { id: true, name: true } });
  // Parcels still in each van: on the way, not delivered yet (the end-of-day check).
  const inVan = new Map(
    (await db.shipment.groupBy({ by: ["courierId"], where: { status: "OUT_FOR_DELIVERY", courierId: { not: null } }, _count: true })).map((g) => [g.courierId!, g._count]),
  );
  const handovers = await db.cashHandover.findMany({
    where: { createdAt: range },
    orderBy: { createdAt: "desc" },
    include: { courier: { select: { name: true } }, receivedBy: { select: { name: true } } },
  });

  // COD still to collect on every parcel in hand (picked up, any day), less what was already paid.
  const inHand = await db.shipment.findMany({
    where: { codAmount: { gt: 0 }, status: { in: ["OUT_FOR_DELIVERY", "AT_WAREHOUSE", "PICKED_UP", "POSTPONED"] } },
    select: { status: true, codAmount: true, codPayments: { select: { amount: true } } },
  });
  const dues = inHand.map((s) => codDue(s.status, s.codAmount, s.codPayments.reduce((a, p) => a + p.amount, 0))).filter((d) => d > 0);
  const outstanding = { sum: dues.reduce((a, d) => a + d, 0), count: dues.length };

  const collected = payments.reduce((a, p) => a + p.amount, 0);
  const heldTotal = held.reduce((a, h) => a + h.amount, 0);
  const courierRows = [...byCourier.values()];
  const methodTotal = (m: string) => courierRows.reduce((a, r) => a + (r.totals[m] ?? 0), 0);

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <nav className="inline-flex rounded-[10px] bg-slate-900/5 p-0.5" aria-label={t("period")}>
          {presets.map((p) => {
            const active = p.from === from && p.to === to;
            return (
              <Link
                key={p.key}
                href={`/cod?from=${p.from}&to=${p.to}`}
                aria-current={active ? "true" : undefined}
                className={cx(
                  "flex h-9 items-center rounded-lg px-3 text-[13px] font-semibold transition-colors duration-150",
                  active ? "bg-white text-ink-950 shadow-sm" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {t(`preset.${p.key}`)}
              </Link>
            );
          })}
        </nav>
        <AutoForm key={`${from}_${to}`} className="flex flex-wrap items-center gap-2">
          <Input type="date" name="from" defaultValue={from} max={today} aria-label={tc("from")} title={tc("from")} className="w-40" />
          <span className="text-slate-400" aria-hidden>–</span>
          <Input type="date" name="to" defaultValue={to} max={today} aria-label={tc("to")} title={tc("to")} className="w-40" />
        </AutoForm>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Banknote} tone="bg-emerald-50 text-emerald-600" label={t("statCollected")} value={colMDL(collected)} hint={t("statPaymentsHint", { count: payments.length })} />
        <Stat icon={Wallet} tone="bg-accent-100 text-accent-600" label={t("held")} value={colMDL(heldTotal)} hint={t("statHeldHint")} />
        <Stat icon={HandCoins} tone="bg-brand-50 text-brand-600" label={t("statToPay")} value={colMDL(sumOf((c) => c.payable))} hint={pendingTotal > 0 ? t("statToPayPendingHint", { amount: money(pendingTotal) }) : t("statToPayHint")} />
        <Stat icon={Truck} label={t("statOnRoad")} value={colMDL(outstanding.sum)} hint={t("statOnRoadHint", { count: outstanding.count })} />
      </div>

      <div className="mt-6 space-y-8">
        {(toClose?.ready || unpaid._count > 0) && (
          <Card title={<span className="inline-flex items-center gap-2"><CalendarCheck className="h-4 w-4 text-slate-500" aria-hidden />{t("closeTitle")}</span>}>
            {toClose?.ready && (
              <details key={toClose.month} className="group">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="text-sm text-slate-700">{t("closeReady", { month: fmtMonth(toClose.month, locale) })}</span>
                  <span className="inline-flex h-9 items-center rounded-[var(--d-r-ctl)] bg-white px-3.5 text-sm font-semibold text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 group-open:hidden">{t("closeButton", { month: fmtMonth(toClose.month, locale) })}</span>
                </summary>
                <ActionForm action={closeMonthAction} className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-4">
                  <input type="hidden" name="month" value={toClose.month} />
                  <p className="text-sm text-slate-700">{t("closeConfirm")}</p>
                  <SubmitButton className="justify-self-start">{t("closeYes", { month: fmtMonth(toClose.month, locale) })}</SubmitButton>
                </ActionForm>
              </details>
            )}
            {unpaid._count > 0 && <p className={cx("text-sm text-slate-700", toClose?.ready && "mt-3 border-t border-slate-100 pt-3")}>{t("unpaidStatements", { count: unpaid._count, amount: money(unpaid._sum.invoice ?? 0) })}</p>}
          </Card>
        )}
        {bankChecks.length > 0 && (
          <Card title={<span className="inline-flex items-center gap-2"><Landmark className="h-4 w-4 text-slate-500" aria-hidden />{t("bankTitle")}</span>} actions={<span className="hidden text-xs text-slate-500 md:inline">{t("bankHint")}</span>}>
            <BankChecks
              rows={bankChecks.map((p) => ({
                id: p.id, at: fmtDateTime(p.collectedAt, locale), amount: p.amount, method: p.method as "CARD" | "TRANSFER",
                trackingNo: p.shipment.trackingNo, shipmentId: p.shipment.id, client: p.shipment.client.name, courier: p.courier?.name ?? null,
              }))}
            />
          </Card>
        )}
        <Card title={t("held")} actions={held.length > 0 && <span className="hidden text-xs text-slate-500 md:inline">{t("heldHint")}</span>} flush>
          {held.length === 0 ? (
            <EmptyState icon={CheckCircle2} title={t("nothingHeld")} hint={t("nothingHeldHint")} className="py-10" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {held.map((h) => {
                const name = heldCouriers.find((c) => c.id === h.courierId)?.name ?? "—";
                return (
                  <li key={h.courierId} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-100 text-xs font-bold text-amber-900" aria-hidden>{initials(name)}</div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-slate-900">{name}</div>
                        <div className="text-xs text-slate-600">
                          {[
                            h.payments > 0 && t("heldPayments", { count: h.payments }),
                            h.reimbursed !== 0 && t("heldReimbursed", { amount: money(h.reimbursed) }),
                            (inVan.get(h.courierId) ?? 0) > 0 && t("inVan", { count: inVan.get(h.courierId)! }),
                          ].filter(Boolean).join(" · ")}
                        </div>
                        {h.short > 0 && <div className="text-xs font-medium text-red-700">{t("heldShort", { amount: money(h.short) })}</div>}
                      </div>
                      <div className="text-2xl font-bold tabular-nums tracking-tight text-ink-950">{money(h.amount)}</div>
                      <ReceiveCash courier={{ id: h.courierId, name, cash: h.amount, short: h.short }} variant="success"><CheckCircle2 className="h-4 w-4" aria-hidden />{t("confirmReceived")}</ReceiveCash>
                  </li>
                );
              })}
            </ul>
          )}
          {handovers.length > 0 && (
            <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
              <div className="mb-2 text-xs font-semibold text-slate-500">{t("recentHandovers")}</div>
              <ul className="space-y-1.5 text-sm">
                {handovers.map((h) => (
                  <li key={h.id} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-slate-700">
                      <span className="font-medium text-slate-900">{h.courier.name}</span>
                      <span className="text-slate-500"> · {fmtDateTime(h.createdAt, locale)} · {t("receivedBy", { by: h.receivedBy.name })}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="font-semibold tabular-nums text-slate-900">{money(h.amount)}</span>
                      {h.amount !== h.expected && (
                        <span className={cx("ml-2 text-xs font-medium tabular-nums", h.amount < h.expected ? "text-red-700" : "text-amber-800")} title={h.note ?? undefined}>
                          {h.amount < h.expected ? t("handoverShort", { amount: money(h.expected - h.amount) }) : t("handoverOver", { amount: money(h.amount - h.expected) })}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        {accounts.length > 0 && (
          <section>
            <SectionTitle>{t("byClient")}</SectionTitle>
            <Table>
              <thead><tr><Th>{t("client")}</Th><Th className="text-right">{t("parcels")}</Th><Th className="text-right">{t("collected")}</Th><Th className="text-right">{t("feesDeducted")}</Th><Th className="text-right">{t("reimbursed")}</Th><Th className="text-right">{t("owedNow")}</Th></tr></thead>
              <tbody>
                {accounts.map((c) => (
                  <tr key={c.id}>
                    <Td><Link href={`/clients/${c.id}/account`} className="font-medium text-slate-900 hover:underline">{c.name}</Link></Td>
                    <Td className="text-right tabular-nums">{c.orders || "—"}</Td>
                    <Td className="text-right tabular-nums">{colMDL(c.collected)}</Td>
                    <Td className="text-right tabular-nums text-slate-600">{minus(deducted(c))}</Td>
                    <Td className="text-right tabular-nums text-slate-600">{minus(c.reimbursed)}</Td>
                    <Td className="text-right font-semibold tabular-nums text-slate-900">{colMDL(c.balance)}</Td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={FOOT}>
                  <Td>{t("total")}</Td>
                  <Td className="text-right tabular-nums">{sumOf((c) => c.orders)}</Td>
                  <Td className="text-right tabular-nums">{colMDL(sumOf((c) => c.collected))}</Td>
                  <Td className="text-right tabular-nums">{minus(sumOf(deducted))}</Td>
                  <Td className="text-right tabular-nums">{minus(sumOf((c) => c.reimbursed))}</Td>
                  <Td className="text-right tabular-nums">{colMDL(sumOf((c) => c.balance))}</Td>
                </tr>
              </tfoot>
            </Table>
          </section>
        )}

        {payments.length === 0 ? (
          <Card><EmptyState icon={Banknote} title={t("noPayments")} hint={t("noPaymentsHint")} /></Card>
        ) : (
          <>
            <section>
              <SectionTitle>{t("byCourier")}</SectionTitle>
              <Table>
                <thead><tr><Th>{t("courier")}</Th>{METHODS.map((m) => <Th key={m} className="text-right">{tc(`method.${m}`)}</Th>)}<Th className="text-right">{t("total")}</Th></tr></thead>
                <tbody>
                  {courierRows.map((r) => (
                    <tr key={r.name}>
                      <Td className="font-medium text-slate-900">{r.name}</Td>
                      {METHODS.map((m) => <Td key={m} className="text-right tabular-nums">{r.totals[m] ? money(r.totals[m]) : <span className="text-slate-400">—</span>}</Td>)}
                      <Td className="text-right font-semibold tabular-nums text-slate-900">{colMDL(r.sum)}</Td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className={FOOT}>
                    <Td>{t("total")}</Td>
                    {METHODS.map((m) => <Td key={m} className="text-right tabular-nums">{colMDL(methodTotal(m))}</Td>)}
                    <Td className="text-right tabular-nums">{colMDL(collected)}</Td>
                  </tr>
                </tfoot>
              </Table>
              <p className="mt-2 px-1 text-xs text-slate-500">{t("cashHint")}</p>
            </section>

            <section>
              <SectionTitle aside={t("statPaymentsHint", { count: payments.length })}>{t("payments")}</SectionTitle>
              <Table>
                <thead><tr><Th>{t("time")}</Th><Th>{t("shipment")}</Th><Th>{t("client")}</Th><Th>{t("courier")}</Th><Th>{t("method")}</Th><Th>{t("receipt")}</Th><Th className="text-right">{t("amount")}</Th></tr></thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="transition-colors duration-150 hover:bg-slate-50">
                      <Td className="whitespace-nowrap text-[13px] tabular-nums text-slate-600">{fmtDateTime(p.collectedAt, locale)}</Td>
                      <Td><Link className="text-brand-700 hover:underline" href={`/shipments/${p.shipment.id}`}><Tracking>{p.shipment.trackingNo}</Tracking></Link></Td>
                      <Td>{p.shipment.client.name}</Td>
                      <Td>{p.courier?.name ?? "—"}</Td>
                      <Td>{tc(`method.${p.method}`)}</Td>
                      <Td className="tabular-nums text-slate-600">{p.receiptNo ?? "—"}</Td>
                      <Td className="text-right font-medium tabular-nums text-slate-900">{colMDL(p.amount)}</Td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className={FOOT}>
                    <Td colSpan={6}>{t("total")}</Td>
                    <Td className="text-right tabular-nums">{colMDL(collected)}</Td>
                  </tr>
                </tfoot>
              </Table>
            </section>
          </>
        )}
      </div>
    </>
  );
}
