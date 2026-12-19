import { describe, expect, it } from "vitest";
import { atSender, stopTask } from "./task";

describe("manifest stop task", () => {
  it("collects new and confirmed orders at the client", () => {
    expect(stopTask("NEW")).toBe("taskPickup");
    expect(stopTask("CONFIRMED")).toBe("taskPickup");
  });

  it("gives returning parcels back to the client", () => {
    expect(stopTask("RETURNING")).toBe("taskReturn");
  });

  it("brings a refused parcel to the warehouse first", () => {
    expect(stopTask("REFUSED")).toBe("taskDepot");
  });

  it("delivers everything else in hand", () => {
    for (const s of ["PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT", "POSTPONED", "ON_HOLD"] as const) expect(stopTask(s)).toBe("taskDeliver");
  });

  it("meets pickups and returns at the sender", () => {
    expect(atSender("taskPickup")).toBe(true);
    expect(atSender("taskReturn")).toBe(true);
    expect(atSender("taskDeliver")).toBe(false);
    expect(atSender("taskDepot")).toBe(false);
  });
});
