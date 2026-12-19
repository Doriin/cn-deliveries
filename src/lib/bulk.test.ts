import { describe, expect, it } from "vitest";
import { bulkOutcome, pickedCourier } from "./bulk";

describe("bulk changes", () => {
  it("needs a courier to be picked; 'none' takes the parcels off their courier", () => {
    expect(pickedCourier("")).toBeUndefined();
    expect(pickedCourier(null)).toBeUndefined();
    expect(pickedCourier("none")).toBeNull();
    expect(pickedCourier("u1")).toBe("u1");
  });
  it("lists the parcels that could not be changed", () => {
    expect(bulkOutcome([], 3)).toEqual({ ok: true });
    expect(bulkOutcome(["CN-261211-0002"], 3)).toEqual({ error: "bulkSomeFailed", details: ["CN-261211-0002"] });
    expect(bulkOutcome(["CN-261211-0001", "CN-261211-0002"], 2)).toEqual({ error: "bulkAllFailed", details: ["CN-261211-0001", "CN-261211-0002"] });
  });
});
