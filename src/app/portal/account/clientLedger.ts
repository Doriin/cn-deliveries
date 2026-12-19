type Line = {
  kind: string;
  change: number;
  balance: number;
  payout?: { id: string; reversalOfId?: string | null; reversal?: { id: string } | null };
  entry?: { id: string; reversalOfId?: string | null; reversedBy?: { id: string } | null };
};

const cancelled = (l: Line) => !!(l.payout && (l.payout.reversalOfId || l.payout.reversal)) || !!(l.entry && (l.entry.reversalOfId || l.entry.reversedBy));

/**
 * The account as its client sees it: a payment or entry cancelled later is left out together with its cancellation,
 * and the balance after each line is counted again. The two make up for each other, so the balance now stays the same.
 */
export function withoutCancelled<L extends Line>(ledger: L[]): L[] {
  let balance = 0;
  return ledger.filter((l) => !cancelled(l)).map((l) => ({ ...l, balance: (balance += l.change) }));
}
