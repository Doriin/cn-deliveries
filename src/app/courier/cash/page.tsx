import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { CASH_METHODS } from "@/lib/courier";
import { formatMDL } from "@/lib/money";
import { calendarDate, fmtDayMonth, todayMD } from "@/lib/dates";
import { getDay } from "../day";
import { HomeRefresh } from "../HomeRefresh";
import { CashTop } from "./CashTop";
import { Group, None } from "../parts";

type Move = { id: string; at: Date; title: string; detail: string; amount: number; /** Went straight to the bank: not part of the cash. */ bank?: boolean };

/** The cash on the courier, and every move that made it: collected, left with clients, handed to the office. */
export default async function CashPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const since = new Date(Date.now() - 14 * 864e5);
  const [t, locale, { cashHeld, checking, rendered }, payments, payouts, handovers] = await Promise.all([
    getTranslations("courier"),
    getLocale(),
    getDay(user.id),
    db.codPayment.findMany({
      // Cash still on the courier stays listed however old it is.
      where: { courierId: user.id, OR: [{ collectedAt: { gte: since } }, { handoverId: null, method: { in: [...CASH_METHODS] } }] },
      include: { shipment: { select: { recipientName: true } } },
    }),
    // Cancelled reimbursements are left out.
    db.clientPayout.findMany({ where: { courierId: user.id, reversalOfId: null, reversal: null, createdAt: { gte: since } }, include: { client: { select: { name: true } } } }),
    db.cashHandover.findMany({ where: { courierId: user.id, createdAt: { gte: since } }, include: { receivedBy: { select: { name: true } } } }),
  ]);
  const moves: Move[] = [
    ...payments.map((p) => ({
      id: p.id, at: p.collectedAt, title: p.shipment.recipientName, detail: [t(`method.${p.method}`), p.receiptNo].filter(Boolean).join(" "),
      amount: p.amount, bank: !(CASH_METHODS as readonly string[]).includes(p.method),
    })),
    ...payouts.map((p) => ({
      id: p.id, at: p.createdAt, title: p.client.name, amount: -p.fromCash,
      detail: [t("leftWithClient"), p.amount > p.fromCash && t("plusOffice", { amount: formatMDL(p.amount - p.fromCash) })].filter(Boolean).join(", "),
    })),
    ...handovers.map((h) => ({ id: h.id, at: h.createdAt, title: t("handedOver"), detail: t("receivedByOffice", { name: h.receivedBy.name }), amount: -h.amount })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  const days = new Map<string, Move[]>();
  for (const m of moves) {
    const day = todayMD(m.at);
    days.set(day, [...(days.get(day) ?? []), m]);
  }

  return (
    <>
      <HomeRefresh />
      <CashTop cashHeld={cashHeld} checking={checking} rendered={rendered} />
      <div className="cr-pad"><Link href="/courier/cash/pay" className="cr-btn">{t("payClient")}</Link></div>
      {moves.length === 0 && <None title={t("cashEmpty")} hint={t("cashEmptyHint")} />}
      {[...days].map(([day, list]) => (
        <Group key={day} title={day === todayMD() ? t("today") : fmtDayMonth(calendarDate(day), locale)}>
          {list.map((m) => (
            <li key={m.id} className="cr-row">
              <div>
                <b>{m.title}</b>
                {m.detail && <small>{m.detail}</small>}
              </div>
              <em data-quiet={m.bank || undefined}>{m.bank ? "" : m.amount < 0 ? "−" : "+"}{formatMDL(Math.abs(m.amount))}</em>
            </li>
          ))}
        </Group>
      ))}
    </>
  );
}
