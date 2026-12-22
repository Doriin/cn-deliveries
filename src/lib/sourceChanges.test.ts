import { describe, expect, it } from "vitest";
import { changedFields, snapshot, sourceAction, withSourceChanges, type SourceInput } from "./sourceChanges";

const input = (o: Partial<SourceInput> = {}): SourceInput => ({
  recipientName: "Ion Popescu", recipientPhone: "+373 69 123 456", recipientAddress: "str. Ismail 1", recipientLocality: "Chișinău",
  weightGrams: 2000, pieces: 1, codAmount: 85_000, type: "PARCEL", contents: null, desiredDate: null, notes: "#A-17", ...o,
});

const order = {
  clientId: "c1", source: "SHEET" as const, senderName: null, senderPhone: null, senderAddress: "str. Depozit 5",
  recipientName: "Ion Popescu", recipientPhone: "+373 69 123 456", backupPhone: "+373 79 000 111", recipientAddress: "str. Ismail 1",
  recipientLocality: "Chișinău", zoneId: "z-chisinau", weightGrams: 2000, pieces: 1, type: "PARCEL" as const, contents: null,
  codAmount: 85_000, desiredDate: null, notes: "#A-17", feeOverridden: false, deliveryFee: 6_000, feeMode: "DEDUCT_FROM_COD" as const, courierId: "andrei",
};

describe("what the client changed in the sheet", () => {
  it("keeps the sheet's values as plain data, days as YYYY-MM-DD", () => {
    expect(snapshot(input({ desiredDate: new Date("2026-12-21T00:00:00Z") }))).toMatchObject({ desiredDate: "2026-12-21", codAmount: 85_000, contents: null });
  });
  it("finds nothing to compare on an order imported before values were kept", () => {
    expect(changedFields(null, snapshot(input()))).toEqual([]);
  });
  it("names the fields that differ", () => {
    const before = snapshot(input());
    expect(changedFields(before, snapshot(input()))).toEqual([]);
    expect(changedFields(before, snapshot(input({ codAmount: 58_000, recipientAddress: "str. Ismail 3" })))).toEqual(["recipientAddress", "codAmount"]);
    expect(changedFields(before, snapshot(input({ desiredDate: new Date("2026-12-22T00:00:00Z") })))).toEqual(["desiredDate"]);
  });
});

describe("what a shop changed", () => {
  const shop = input({ backupPhone: null, senderAddress: null });
  it("compares only what the source gives", () => {
    expect(Object.keys(snapshot(input()))).not.toContain("backupPhone");
    expect(changedFields({ ...snapshot(shop), backupPhone: "+373 79 000 111" }, snapshot(input()))).toEqual([]);
  });
  it("follows the backup phone and the pickup address too", () => {
    const after = input({ backupPhone: "+373 79 000 222", senderAddress: "str. Uzinelor 9" });
    const changed = changedFields(snapshot(shop), snapshot(after));
    expect(changed).toEqual(["backupPhone", "senderAddress"]);
    expect(withSourceChanges(order, after, changed)).toMatchObject({ backupPhone: "+373 79 000 222", senderAddress: "str. Uzinelor 9", recipientName: "Ion Popescu" });
  });
});

describe("what to do with a change", () => {
  it("applies it while the parcel is still with the client", () => {
    expect(sourceAction("NEW", ["codAmount"])).toBe("apply");
    expect(sourceAction("CONFIRMED", ["codAmount"])).toBe("apply");
  });
  it("only tells the office once the parcel was picked up", () => {
    expect(sourceAction("PICKED_UP", ["codAmount"])).toBe("flag");
    expect(sourceAction("OUT_FOR_DELIVERY", ["recipientAddress"])).toBe("flag");
    expect(sourceAction("FAILED_ATTEMPT", ["recipientPhone"])).toBe("flag");
  });
  it("leaves finished orders and unchanged rows alone", () => {
    expect(sourceAction("DELIVERED", ["codAmount"])).toBe("none");
    expect(sourceAction("CANCELLED", ["codAmount"])).toBe("none");
    expect(sourceAction("NEW", [])).toBe("none");
  });
});

describe("applying a change", () => {
  it("takes only the changed fields from the sheet and keeps what the office set", () => {
    const next = withSourceChanges(order, input({ codAmount: 58_000, recipientName: "Ion P." }), ["codAmount"]);
    expect(next).toMatchObject({ codAmount: 58_000, recipientName: "Ion Popescu", backupPhone: "+373 79 000 111", senderAddress: "str. Depozit 5", courierId: "andrei", zoneId: "z-chisinau" });
  });
  it("finds the zone again when the locality changed", () => {
    expect(withSourceChanges(order, input({ recipientLocality: "Ialoveni" }), ["recipientLocality"])).toMatchObject({ recipientLocality: "Ialoveni", zoneId: null });
  });
});
