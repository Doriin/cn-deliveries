import { todayMD } from "@/lib/dates";

type Line = {
  kind: string;
  at: Date;
  change: number;
  balance: number;
  payout?: { id: string; reversalOfId?: string | null; reversal?: { id: string } | null };
  entry?: { id: string; reversalOfId?: string | null; reversedBy?: { id: string } | null };
};

const monthOf = (d: Date) => todayMD(d).slice(0, 7);
const own = (l: Line) => l.payout ?? l.entry;
/** The payment this line cancels, or the line that cancelled it. */
const pairOf = (l: Line) => own(l)?.reversalOfId ?? l.payout?.reversal?.id ?? l.entry?.reversedBy?.id;

/**
 * The account as its client sees it: a payment or entry cancelled in the same month is left out together with its cancellation,
 * and the balance after each line is counted again. One cancelled in a later month stays, and so does its cancellation: each
 * month closes with the balance on its statement.
 */
export function withoutCancelled<L extends Line>(ledger: L[]): L[] {
  const times = new Map(ledger.map((l) => [own(l)?.id, l.at]));
  const sameMonth = (a: Date, b?: Date) => !!b && monthOf(a) === monthOf(b);
  let balance = 0;
  return ledger.filter((l) => !pairOf(l) || !sameMonth(l.at, times.get(pairOf(l)))).map((l) => ({ ...l, balance: (balance += l.change) }));
}
