import { describe, expect, it } from "vitest";
import { canOpenFile, type FileOwner } from "./fileAccess";

const admin = { id: "a", role: "ADMIN", clientId: null } as const;
const dispatcher = { id: "d", role: "DISPATCHER", clientId: null } as const;
const courier = { id: "c", role: "COURIER", clientId: null } as const;
const client = { id: "k", role: "CLIENT", clientId: "shop" } as const;

const contract: FileOwner = { kind: "document", adminOnly: true };
const licence: FileOwner = { kind: "document", adminOnly: false };
const receipt: FileOwner = { kind: "receipt", driverId: "c" };
const proof: FileOwner = { kind: "proof", clientId: "shop", shown: true, couriers: ["c"] };

describe("canOpenFile", () => {
  it("company documents are for the office, and some only for admins", () => {
    expect(canOpenFile(admin, contract)).toBe(true);
    expect(canOpenFile(dispatcher, contract)).toBe(false);
    expect(canOpenFile(dispatcher, licence)).toBe(true);
    for (const who of [courier, client]) for (const what of [contract, licence]) expect(canOpenFile(who, what)).toBe(false);
  });
  it("a driver opens only their own receipts", () => {
    expect(canOpenFile(courier, receipt)).toBe(true);
    expect(canOpenFile({ ...courier, id: "other" }, receipt)).toBe(false);
    expect(canOpenFile(dispatcher, receipt)).toBe(true);
    expect(canOpenFile(client, receipt)).toBe(false);
  });
  it("proofs of delivery: the office, the parcel's drivers, and the client whose order it is", () => {
    for (const who of [admin, dispatcher, courier, client]) expect(canOpenFile(who, proof)).toBe(true);
    expect(canOpenFile({ ...courier, id: "other" }, proof)).toBe(false);
    expect(canOpenFile(courier, { ...proof, couriers: [] })).toBe(false);
    expect(canOpenFile({ ...client, clientId: "other" }, proof)).toBe(false);
    expect(canOpenFile({ ...client, clientId: null }, proof)).toBe(false);
    expect(canOpenFile(client, { ...proof, shown: false })).toBe(false);
  });
  it("the signature for cash left with a client: the office, the driver who left it, and that client", () => {
    const signed: FileOwner = { kind: "payout", clientId: "shop", shown: true, driverId: "c" };
    for (const who of [admin, dispatcher, courier, client]) expect(canOpenFile(who, signed)).toBe(true);
    expect(canOpenFile({ ...courier, id: "other" }, signed)).toBe(false);
    expect(canOpenFile({ ...client, clientId: "other" }, signed)).toBe(false);
    expect(canOpenFile(client, { ...signed, shown: false })).toBe(false);
  });
  it("a file nothing refers to is closed to everyone", () => {
    for (const who of [admin, dispatcher, courier, client]) expect(canOpenFile(who, null)).toBe(false);
  });
});
