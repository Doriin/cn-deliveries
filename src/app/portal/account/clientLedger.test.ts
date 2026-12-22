import { describe, expect, it } from "vitest";
import { clientLedger, summarize } from "@/lib/accounts";
import { withoutCancelled } from "./clientLedger";

const at = (day: string) => new Date(`${day}T10:00:00Z`);
const order = (id: string, day: string, codPaid: number) => ({
  id, trackingNo: id, recipientName: "Ion", status: "DELIVERED" as const, closedAt: at(day), codPaid, deliveryFee: 6000, volumeFee: null, feeMode: "DEDUCT_FROM_COD" as const, codFeeBps: 0,
});
const payout = (id: string, day: string, amount: number, reversalOfId: string | null = null, reversal: string | null = null) => ({
  id, amount, createdAt: at(day), reversalOfId, reversal: reversal ? { id: reversal } : null,
});

describe("withoutCancelled", () => {
  const orders = [order("a", "2026-11-02", 50_000), order("b", "2026-11-05", 30_000)];
  const later = payout("p2", "2026-11-06", 10_000);

  it("leaves out a payment cancelled in the same month, with the balances counted again", () => {
    const ledger = clientLedger(orders, [payout("p1", "2026-11-03", 20_000, null, "p1x"), payout("p1x", "2026-11-04", -20_000, "p1"), later]);
    const shown = withoutCancelled(ledger);
    expect(shown.map((l) => l.id)).toEqual(["a", "b", "p2"]);
    expect(shown.map((l) => l.balance)).toEqual([44_000, 68_000, 58_000]);
    expect(shown.at(-1)!.balance).toBe(ledger.at(-1)!.balance);
  });

  it("keeps a payment cancelled in another month, so each month closes as on its statement", () => {
    const ledger = clientLedger(orders, [payout("p1", "2026-11-03", 20_000, null, "p1x"), payout("p1x", "2026-12-01", -20_000, "p1"), later]);
    const shown = withoutCancelled(ledger);
    expect(shown).toEqual(ledger);
    for (const [from, to] of [["2026-11-01", "2026-12-01"], ["2026-12-01", "2027-01-01"]] as const)
      expect(summarize(shown, at(from), at(to))).toEqual(summarize(ledger, at(from), at(to)));
    expect(summarize(shown, at("2026-11-01"), at("2026-12-01")).closing).toBe(38_000);
    expect(shown.at(-1)!.balance).toBe(58_000);
  });

  it("splits months at midnight in Moldova", () => {
    const night = (id: string, iso: string, amount: number, of: string | null, by: string | null) => ({ ...payout(id, "2026-11-30", amount, of, by), createdAt: new Date(iso) });
    const ledger = clientLedger(orders, [night("p1", "2026-11-30T21:00:00Z", 20_000, null, "p1x"), night("p1x", "2026-11-30T22:30:00Z", -20_000, "p1", null)]);
    expect(withoutCancelled(ledger)).toHaveLength(4);
  });
});
