import { describe, expect, it } from "vitest";
import { rowMatch } from "./changes";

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
