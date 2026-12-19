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
  const ledger = clientLedger(
    [order("a", "2026-11-02", 50_000), order("b", "2026-11-05", 30_000)],
    [payout("p1", "2026-11-03", 20_000, null, "p1x"), payout("p1x", "2026-12-01", -20_000, "p1"), payout("p2", "2026-11-06", 10_000)],
  );

  it("leaves out a cancelled payment and its cancellation, with the balances counted again", () => {
    const shown = withoutCancelled(ledger);
    expect(shown.map((l) => l.id)).toEqual(["a", "b", "p2"]);
    expect(shown.map((l) => l.balance)).toEqual([44_000, 68_000, 58_000]);
    expect(shown.at(-1)!.balance).toBe(ledger.at(-1)!.balance);
  });

  it("gives each month the balance it closed with, without the cancelled payment", () => {
    const november = summarize(withoutCancelled(ledger), at("2026-11-01"), at("2026-12-01"));
    expect(november.reimbursed).toBe(10_000);
    expect(november.closing).toBe(58_000);
  });
});
