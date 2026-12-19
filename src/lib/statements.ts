import { summarize, type BookedItem, type EntryRow, type LedgerLine, type PayoutRow } from "./accounts";

/**
 * Closing a month: each client with activity gets a numbered statement that freezes the month's orders. Months close in
 * order, for every client at once, only once they are over. Later changes show as corrections in the open months.
 */

export type StatementSummary = ReturnType<typeof bookMonth>["summary"];

/** What a month books for one client: its orders and corrections, frozen, and the month's totals. */
export function bookMonth<L extends LedgerLine<PayoutRow, EntryRow>>(ledger: L[], start: Date, end: Date) {
  const { lines, ...summary } = summarize(ledger, start, end);
  const items: BookedItem[] = [];
  for (const l of lines) {
    if (l.kind !== "order" && l.kind !== "fix") continue;
    const { codPending: _pending, ...order } = l.order;
    const frozen = { ...order, closedAt: order.closedAt.toISOString() };
    const at = l.at.toISOString();
    if (l.kind === "fix") items.push({ id: l.order.id, fix: true, at, order: frozen, change: l.change, invoice: l.invoice });
    else items.push({ id: l.order.id, at, order: frozen, change: l.change, invoice: l.effect.invoice, effect: l.effect });
  }
  return { items, summary, active: lines.length > 0 };
}

/** The month to close next: the one after the last closed, or the first with activity. */
export const firstOpenMonth = (lastClosed: string | null, firstActive: string | null): string | null => {
  if (!lastClosed) return firstActive;
  const [y, m] = lastClosed.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 7);
};

/** Whether a month (YYYY-MM) is over on `today` (YYYY-MM-DD, Moldova). */
export const monthOver = (month: string, today: string): boolean => month < today.slice(0, 7);

/** "2026/0007" */
export const statementNumber = (s: { year: number; seq: number }): string => `${s.year}/${String(s.seq).padStart(4, "0")}`;
