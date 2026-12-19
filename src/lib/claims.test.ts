import { describe, expect, it } from "vitest";
import { takenFromOthers } from "./claims";

const at = new Date("2026-12-19T10:00:00Z");
const change = (data: unknown) => ({ shipmentId: "s1", data, createdAt: at, shipment: { trackingNo: "CN-261219-0007" } });

describe("takenFromOthers", () => {
  it("keeps only parcels that were with another courier", () => {
    expect(takenFromOthers([change({ courierId: ["Ion", "Vasile"] })])).toEqual([{ shipmentId: "s1", trackingNo: "CN-261219-0007", from: "Ion", to: "Vasile", at }]);
    expect(takenFromOthers([change({ courierId: [null, "Vasile"] }), change({ backupPhone: ["1", "2"] }), change(null), change({ courierId: "x" })])).toEqual([]);
  });
});
