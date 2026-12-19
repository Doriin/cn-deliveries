import { describe, expect, it } from "vitest";
import { changedFields, rowMatch, sheetAction, snapshot, withSheetChanges, type SheetInput } from "./changes";

const input = (o: Partial<SheetInput> = {}): SheetInput => ({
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

describe("what to do with a change", () => {
  it("applies it while the parcel is still with the client", () => {
    expect(sheetAction("NEW", ["codAmount"])).toBe("apply");
    expect(sheetAction("CONFIRMED", ["codAmount"])).toBe("apply");
  });
  it("only tells the office once the parcel was picked up", () => {
    expect(sheetAction("PICKED_UP", ["codAmount"])).toBe("flag");
    expect(sheetAction("OUT_FOR_DELIVERY", ["recipientAddress"])).toBe("flag");
    expect(sheetAction("FAILED_ATTEMPT", ["recipientPhone"])).toBe("flag");
  });
  it("leaves finished orders and unchanged rows alone", () => {
    expect(sheetAction("DELIVERED", ["codAmount"])).toBe("none");
    expect(sheetAction("CANCELLED", ["codAmount"])).toBe("none");
    expect(sheetAction("NEW", [])).toBe("none");
  });
});

describe("a new row and the order already saved under its key", () => {
  it("creates an order when there is none", () => {
    expect(rowMatch(null)).toBe("create");
  });
  it("refuses a row that repeats an order still listed in the sheet", () => {
    expect(rowMatch({ status: "NEW", trackingInSheet: true })).toBe("duplicate");
  });
  it("writes the tracking number again on an open order that lost it", () => {
    expect(rowMatch({ status: "CONFIRMED", trackingInSheet: false })).toBe("reuse");
    expect(rowMatch({ status: "OUT_FOR_DELIVERY", trackingInSheet: false })).toBe("reuse");
  });
  it("makes a new order when the key belonged to a finished one (cleared rows, order numbers starting over)", () => {
    expect(rowMatch({ status: "DELIVERED", trackingInSheet: false })).toBe("replace");
    expect(rowMatch({ status: "RETURNED", trackingInSheet: false })).toBe("replace");
    expect(rowMatch({ status: "CANCELLED", trackingInSheet: false })).toBe("replace");
  });
});

describe("applying a change", () => {
  it("takes only the changed fields from the sheet and keeps what the office set", () => {
    const next = withSheetChanges(order, input({ codAmount: 58_000, recipientName: "Ion P." }), ["codAmount"]);
    expect(next).toMatchObject({ codAmount: 58_000, recipientName: "Ion Popescu", backupPhone: "+373 79 000 111", senderAddress: "str. Depozit 5", courierId: "andrei", zoneId: "z-chisinau" });
  });
  it("finds the zone again when the locality changed", () => {
    expect(withSheetChanges(order, input({ recipientLocality: "Ialoveni" }), ["recipientLocality"])).toMatchObject({ recipientLocality: "Ialoveni", zoneId: null });
  });
});
