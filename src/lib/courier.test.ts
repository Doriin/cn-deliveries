import { describe, expect, it } from "vitest";
import {
  batchTarget, checkCod, checkSigned, codAtDoor, courierNextStatuses, courierPrimaryStatus, courierSection, courierSteps, courierTab, extractTracking, isBatch, laterDays,
  matchesParcel, parseQuery, validateProof,
} from "./courier";

describe("courier rules", () => {
  it("never offers office-only statuses", () => {
    expect(courierNextStatuses("NEW")).toEqual(["PICKED_UP", "ON_HOLD"]);
    expect(courierNextStatuses("OUT_FOR_DELIVERY")).toContain("DELIVERED");
    expect(courierNextStatuses("ON_HOLD")).not.toContain("CANCELLED");
  });
  it("offers handing a parcel back to the sender without the in-transit step", () => {
    expect(courierNextStatuses("FAILED_ATTEMPT")).toContain("RETURNED");
    expect(courierNextStatuses("REFUSED")).toContain("RETURNED");
  });
  it("requires receiver name and photo or signature on delivery", () => {
    expect(validateProof({ to: "DELIVERED", receivedBy: "", hasPhoto: true, hasSignature: false })).toBe("receivedByRequired");
    expect(validateProof({ to: "DELIVERED", receivedBy: "Ana", hasPhoto: false, hasSignature: false })).toBe("proofRequired");
    expect(validateProof({ to: "DELIVERED", receivedBy: "Ana", hasPhoto: false, hasSignature: true })).toBeNull();
    expect(validateProof({ to: "FAILED_ATTEMPT", hasPhoto: false, hasSignature: false })).toBeNull();
  });
  it("requires the name and the signature of who takes a return or cash", () => {
    expect(validateProof({ to: "RETURNED", receivedBy: " ", hasPhoto: true, hasSignature: true })).toBe("receivedByRequired");
    expect(validateProof({ to: "RETURNED", receivedBy: "Ana", hasPhoto: true, hasSignature: false })).toBe("signatureRequired");
    expect(validateProof({ to: "RETURNED", receivedBy: "Ana", hasPhoto: false, hasSignature: true })).toBeNull();
    expect(validateProof({ to: "RETURNING", hasPhoto: false, hasSignature: false })).toBeNull();
    expect(checkSigned({ receivedBy: null, hasSignature: true })).toBe("receivedByRequired");
    expect(checkSigned({ receivedBy: "Ana", hasSignature: false })).toBe("signatureRequired");
    expect(checkSigned({ receivedBy: "Ana", hasSignature: true })).toBeNull();
  });
  it("extracts tracking numbers from scans", () => {
    expect(extractTracking("https://cn-deliveries.com/track/CN-261117-0001")).toBe("CN-261117-0001");
    expect(extractTracking("cn-261117-0042")).toBe("CN-261117-0042");
    expect(extractTracking("hello")).toBeNull();
  });
  it("picks the forward step as the main button", () => {
    expect(courierPrimaryStatus("NEW")).toBe("PICKED_UP");
    expect(courierPrimaryStatus("PICKED_UP")).toBe("AT_WAREHOUSE");
    expect(courierPrimaryStatus("AT_WAREHOUSE")).toBe("OUT_FOR_DELIVERY");
    expect(courierPrimaryStatus("OUT_FOR_DELIVERY")).toBe("DELIVERED");
    expect(courierPrimaryStatus("FAILED_ATTEMPT")).toBe("DELIVERED");
    expect(courierPrimaryStatus("REFUSED")).toBe("RETURNING");
    expect(courierPrimaryStatus("RETURNING")).toBe("RETURNED");
    expect(courierPrimaryStatus("DELIVERED")).toBeNull();
  });
  it("takes a parcel blocked before pickup from its sender first", () => {
    expect(courierNextStatuses("ON_HOLD", false)).toEqual(["PICKED_UP"]);
    expect(courierPrimaryStatus("ON_HOLD", false)).toBe("PICKED_UP");
    expect(courierPrimaryStatus("ON_HOLD", true)).toBe("AT_WAREHOUSE");
    expect(courierSteps("ON_HOLD", "RETURNED", false)).toBeNull();
    expect(courierSteps("ON_HOLD", "RETURNED", true)).toEqual(["RETURNED"]);
  });
  it("only offers a main button that the courier is allowed to press", () => {
    for (const from of ["NEW", "CONFIRMED", "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT", "POSTPONED", "ON_HOLD", "REFUSED", "RETURNING"] as const) {
      expect(courierSteps(from, courierPrimaryStatus(from)!)).not.toBeNull();
    }
  });
  it("closes a retry in one go, through a new delivery", () => {
    expect(courierSteps("OUT_FOR_DELIVERY", "DELIVERED")).toEqual(["DELIVERED"]);
    expect(courierSteps("FAILED_ATTEMPT", "DELIVERED")).toEqual(["OUT_FOR_DELIVERY", "DELIVERED"]);
    expect(courierSteps("FAILED_ATTEMPT", "FAILED_ATTEMPT")).toEqual(["OUT_FOR_DELIVERY", "FAILED_ATTEMPT"]);
    expect(courierSteps("NEW", "DELIVERED")).toBeNull();
    expect(courierSteps("DELIVERED", "RETURNED")).toBeNull();
  });
  it("asks for the COD at the door, also on a second try", () => {
    expect(codAtDoor("OUT_FOR_DELIVERY", 45_000, 0)).toBe(45_000);
    expect(codAtDoor("FAILED_ATTEMPT", 45_000, 20_000)).toBe(25_000);
    expect(codAtDoor("OUT_FOR_DELIVERY", 45_000, 50_000)).toBe(0);
    expect(codAtDoor("AT_WAREHOUSE", 45_000, 0)).toBe(0);
  });
  it("moves several parcels at once, each with its own step", () => {
    expect(batchTarget("visit", "NEW")).toBe("PICKED_UP");
    expect(batchTarget("visit", "RETURNING")).toBe("RETURNED");
    expect(batchTarget("unload", "PICKED_UP")).toBe("AT_WAREHOUSE");
    expect(batchTarget("unload", "REFUSED")).toBe("RETURNING");
    expect(batchTarget("load", "OUT_FOR_DELIVERY")).toBeNull();
    expect(batchTarget("unload", "FAILED_ATTEMPT")).toBe("AT_WAREHOUSE");
    expect(batchTarget("unload", "POSTPONED")).toBe("AT_WAREHOUSE");
    expect(isBatch("visit")).toBe(true);
    expect(isBatch("toString")).toBe(false);
  });
  it("takes a return along without a new step", () => {
    expect(batchTarget("load", "RETURNING")).toBe("RETURNING");
    expect(batchTarget("visit", "RETURNING")).toBe("RETURNED");
  });
  it("refuses a COD that changed since the courier saw it, or that is not exactly what is due", () => {
    expect(checkCod({ due: 52_000, seen: 52_000, amount: 52_000 })).toBeNull();
    expect(checkCod({ due: 52_000, seen: 52_000, amount: 520_000 })).toBe("amountTooHigh");
    expect(checkCod({ due: 52_000, seen: 52_000, amount: 50_000 })).toBe("codNotCollected");
    expect(checkCod({ due: 52_000, seen: 52_000, amount: null })).toBe("invalidAmount");
    expect(checkCod({ due: 52_000, seen: 40_000, amount: 52_000 })).toBe("codChanged");
    expect(checkCod({ due: 52_000, seen: NaN, amount: 52_000 })).toBe("codChanged");
    expect(checkCod({ due: 30_000, seen: 0, amount: null })).toBe("codChanged");
    expect(checkCod({ due: 0, seen: 0, amount: null })).toBeNull();
  });
  it("offers tomorrow and the next working day for a postponed delivery", () => {
    expect(laterDays("2026-12-08")).toEqual(["2026-12-09", "2026-12-10"]); // Tuesday
    expect(laterDays("2026-12-10")).toEqual(["2026-12-11", "2026-12-14"]); // Thursday: Friday, then Monday
    expect(laterDays("2026-12-11")).toEqual(["2026-12-12", "2026-12-14"]); // Friday: Saturday, then Monday
  });
  it("reads a typed label number with or without CN, dashes or spaces, or its last digits", () => {
    expect(parseQuery("CN-261117-0042")).toEqual({ tracking: "CN-261117-0042" });
    expect(parseQuery("261117 0042")).toEqual({ tracking: "CN-261117-0042" });
    expect(parseQuery("cn 2611170042")).toEqual({ tracking: "CN-261117-0042" });
    expect(parseQuery(" 0042 ")).toEqual({ tail: "0042" });
    expect(parseQuery("Ion Popescu")).toEqual({ text: "Ion Popescu" });
    expect(parseQuery("069 123 456")).toEqual({ text: "069 123 456" });
    expect(parseQuery("  ")).toBeNull();
  });
  it("finds a parcel by name, street or phone, whatever the diacritics", () => {
    const p = ["Ion Popescu", "str. Ștefan cel Mare 12", "Chișinău", "+37369123456", null];
    expect(matchesParcel(p, "popescu")).toBe(true);
    expect(matchesParcel(p, "stefan mare")).toBe(true);
    expect(matchesParcel(p, "069 123 456")).toBe(true);
    expect(matchesParcel(p, "69123456")).toBe(true);
    expect(matchesParcel(p, "Ionescu")).toBe(false);
    expect(matchesParcel(p, "079 123 456")).toBe(false);
  });
  it("sends the courier back to the tab a parcel was on", () => {
    expect(courierTab("FAILED_ATTEMPT")).toBe("deliver");
    expect(courierTab("RETURNING")).toBe("pickups");
    expect(courierTab("ON_HOLD")).toBe("depot");
  });
  it("groups the daily list into sections", () => {
    expect(courierSection("OUT_FOR_DELIVERY")).toBe("deliver");
    expect(courierSection("CONFIRMED")).toBe("pickup");
    expect(courierSection("AT_WAREHOUSE")).toBe("withMe");
    expect(courierSection("POSTPONED")).toBe("other");
  });
});
