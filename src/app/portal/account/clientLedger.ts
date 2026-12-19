type Line = { kind: "order" | "payout"; change: number; balance: number; payout?: { reversalOfId: string | null; reversal: { id: string } | null } };

/**
 * The account as its client sees it: a payment cancelled later is left out together with its cancellation,
 * and the balance after each line is counted again. The two make up for each other, so the balance now stays the same.
 */
export function withoutCancelled<L extends Line>(ledger: L[]): L[] {
  let balance = 0;
  return ledger.filter((l) => !l.payout || (!l.payout.reversalOfId && !l.payout.reversal)).map((l) => ({ ...l, balance: (balance += l.change) }));
}
