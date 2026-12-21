import { describe, expect, it } from "vitest";
import { bulkOutcome, byReason, pickedCourier } from "./bulk";

describe("bulk changes", () => {
  it("needs a courier to be picked; 'none' takes the parcels off their courier", () => {
    expect(pickedCourier("")).toBeUndefined();
    expect(pickedCourier(null)).toBeUndefined();
    expect(pickedCourier("none")).toBeNull();
    expect(pickedCourier("u1")).toBe("u1");
  });
  it("tells whether some or all of the parcels could not be changed", () => {
    expect(bulkOutcome([], 0, 3)).toEqual({ ok: true });
    expect(bulkOutcome(["why"], 1, 3)).toEqual({ error: "bulkSomeFailed", details: ["why"] });
    expect(bulkOutcome(["why"], 2, 2)).toEqual({ error: "bulkAllFailed", details: ["why"] });
  });
  it("tells each reason once, with the parcels it stopped", () => {
    const f = [{ no: "CN-1", why: "codNotCollected" }, { no: "CN-2", why: "invalidTransition" }, { no: "CN-3", why: "codNotCollected" }];
    expect(byReason(f)).toEqual([["codNotCollected", ["CN-1", "CN-3"]], ["invalidTransition", ["CN-2"]]]);
  });
});
