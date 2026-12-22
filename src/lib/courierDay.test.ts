import { describe, expect, it } from "vitest";
import type { ShipmentStatus } from "@prisma/client";
import { codAtDoor, courierSection } from "./courier";
import { cashToLeave, courierTabs, isInVan, onTheList, orderStops, stopKey, type CourierStop } from "./courierDay";

let n = 0;
const stop = (status: ShipmentStatus, over: Partial<CourierStop> = {}): CourierStop => {
  const section = courierSection(status);
  return {
    id: `s${++n}`, trackingNo: `CN-261117-${n}`, status, section, reason: null, note: null, atPickup: section === "pickup", inVan: isInVan(status, null), later: false, leftToday: false,
    address: "str. Decebal 1", locality: "Chișinău",
    name: "Ana", phone: null, backupPhone: null, recipientName: "Ana", recipientAddress: "str. Decebal 1", recipientLocality: "Chișinău",
    clientId: "c1", client: "Magazin", sender: { address: "str. Columna 5", phone: null }, toLeave: 0, codLeft: 0, codAtDoor: codAtDoor(status, 0, 0), notes: null, recipientNote: null, pieces: 1, weightGrams: 0, ...over,
  };
};

describe("courier day", () => {
  it("orders stops: out for delivery, retries, pickups, then the rest", () => {
    const ordered = orderStops((["AT_WAREHOUSE", "ON_HOLD", "NEW", "FAILED_ATTEMPT", "CONFIRMED", "PICKED_UP", "OUT_FOR_DELIVERY"] as const).map((s) => stop(s)));
    expect(ordered.map((s) => s.status)).toEqual(["OUT_FOR_DELIVERY", "FAILED_ATTEMPT", "CONFIRMED", "NEW", "PICKED_UP", "AT_WAREHOUSE", "ON_HOLD"]);
  });
  it("keeps one locality together, then goes by address", () => {
    const ordered = orderStops([
      stop("OUT_FOR_DELIVERY", { locality: "Durlești", address: "str. Nucilor 2" }),
      stop("OUT_FOR_DELIVERY", { locality: "Ciocana", address: "str. Mircea 12" }),
      stop("OUT_FOR_DELIVERY", { locality: "Ciocana", address: "str. Mircea 3" }),
    ]);
    expect(ordered.map((s) => s.address)).toEqual(["str. Mircea 3", "str. Mircea 12", "str. Nucilor 2"]);
  });
  it("follows the order set by the office", () => {
    const [a, b] = [stop("OUT_FOR_DELIVERY", { address: "str. Alba 1" }), stop("OUT_FOR_DELIVERY", { address: "str. Zorilor 1" })];
    expect(orderStops([a, b], [b.id, a.id])).toEqual([b, a]);
  });
  it("does not change the list it was given", () => {
    const stops = [stop("NEW"), stop("OUT_FOR_DELIVERY")];
    orderStops(stops);
    expect(stops[0]!.status).toBe("NEW");
  });
  it("asks to leave cash only where a parcel is picked up from a client who is owed money", () => {
    expect(cashToLeave("NEW", 324_000)).toBe(324_000);
    expect(cashToLeave("CONFIRMED", 324_000)).toBe(324_000);
    expect(cashToLeave("PICKED_UP", 324_000)).toBe(0);
    expect(cashToLeave("OUT_FOR_DELIVERY", 324_000)).toBe(0);
    expect(cashToLeave("NEW", 0)).toBe(0);
    expect(cashToLeave("NEW", -5_000)).toBe(0);
    expect(cashToLeave("NEW", undefined)).toBe(0);
  });
  it("puts every open parcel on a tab; a failed one is also among those to leave at the warehouse", () => {
    const open: ShipmentStatus[] = ["NEW", "CONFIRMED", "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT", "POSTPONED", "ON_HOLD", "REFUSED", "RETURNING"];
    const tabs = courierTabs(orderStops(open.map((s) => stop(s))));
    const pickups = tabs.pickups.flatMap((c) => [...c.pickUp, ...c.giveBack]);
    const listed = [...tabs.deliver.flatMap((g) => g.stops), ...tabs.retry, ...pickups, ...tabs.load, ...tabs.unload.filter((s) => s.status !== "FAILED_ATTEMPT"), ...tabs.left, ...tabs.held];
    expect(listed.map((s) => s.status).sort()).toEqual([...open].sort());
    expect(tabs.load.map((s) => s.status)).toEqual(["AT_WAREHOUSE", "POSTPONED"]);
    expect(tabs.unload.map((s) => s.status)).toEqual(["FAILED_ATTEMPT", "PICKED_UP", "REFUSED"]);
    expect(tabs.returns.map((s) => s.status)).toEqual(["RETURNING"]);
  });
  it("keeps whatever is in the van on the list, whatever its date", () => {
    expect(isInVan("PICKED_UP", "NEW")).toBe(true);
    expect(isInVan("REFUSED", "OUT_FOR_DELIVERY")).toBe(true);
    expect(isInVan("POSTPONED", "OUT_FOR_DELIVERY")).toBe(true);
    expect(isInVan("POSTPONED", "FAILED_ATTEMPT")).toBe(true);
    expect(isInVan("POSTPONED", "AT_WAREHOUSE")).toBe(false);
    expect(isInVan("AT_WAREHOUSE", "PICKED_UP")).toBe(false);
    expect(onTheList({ status: "OUT_FOR_DELIVERY", inVan: true, later: true })).toBe(true);
    expect(onTheList({ status: "POSTPONED", inVan: true, later: true })).toBe(true);
    expect(onTheList({ status: "RETURNING", inVan: false, later: true })).toBe(true);
    expect(onTheList({ status: "AT_WAREHOUSE", inVan: false, later: true })).toBe(false);
    expect(onTheList({ status: "NEW", inVan: false, later: true })).toBe(false);
    expect(onTheList({ status: "POSTPONED", inVan: false, later: false })).toBe(true);
  });
  it("asks to leave at the warehouse what failed or was postponed at the door", () => {
    const failed = stop("FAILED_ATTEMPT");
    const postponed = stop("POSTPONED", { inVan: true, later: true });
    const dueAgain = stop("POSTPONED", { inVan: true });
    const waiting = stop("POSTPONED");
    const tabs = courierTabs([failed, postponed, dueAgain, waiting]);
    expect(tabs.retry).toEqual([failed]);
    expect(tabs.unload).toEqual([failed, postponed]);
    expect(tabs.load).toEqual([dueAgain, waiting]);
  });
  it("lists returns at the warehouse to take along, and offers them at the client only from the day after they were left", () => {
    const [waiting, leftNow] = [stop("RETURNING"), stop("RETURNING", { leftToday: true })];
    const tabs = courierTabs([waiting, leftNow]);
    expect(tabs.returns).toEqual([waiting]);
    expect(tabs.left).toEqual([leftNow]);
    expect(tabs.pickups.flatMap((c) => c.giveBack)).toEqual([waiting]);
    expect(tabs.load).toEqual([]);
  });
  it("goes through the clients in route order, or in the office's order", () => {
    const at = (address: string, clientId: string) => stop("NEW", { clientId, client: clientId, sender: { address, phone: null } });
    const [zorilor, alba, columna] = [at("str. Zorilor 3", "A"), at("str. Alba 1", "B"), at("bd. Columna 5", "C")];
    expect(courierTabs([zorilor, alba, columna]).pickups.map((c) => c.client)).toEqual(["B", "C", "A"]);
    expect(courierTabs([zorilor, alba, columna], [zorilor.id]).pickups.map((c) => c.client)).toEqual(["A", "B", "C"]);
  });
  it("does not offer to load what the courier has just left at the warehouse", () => {
    const [waiting, left] = [stop("AT_WAREHOUSE"), stop("AT_WAREHOUSE", { leftToday: true })];
    const tabs = courierTabs([waiting, left]);
    expect(tabs.load).toEqual([waiting]);
    expect(tabs.left).toEqual([left]);
  });
  it("makes one stop of a client's pickups and returns, and another for their second address", () => {
    const tabs = courierTabs([stop("NEW", { toLeave: 5_000 }), stop("RETURNING"), stop("CONFIRMED", { sender: { address: "str. Ismail 9", phone: null } })]);
    expect(tabs.pickups.map((c) => [c.address, c.pickUp.length, c.giveBack.length, c.toLeave]).sort()).toEqual([["str. Columna 5", 1, 1, 5_000], ["str. Ismail 9", 1, 0, 0]]);
  });
  it("gives a client's address the same key however it is written", () => {
    expect(stopKey("c1", "Str. Columna 5")).toBe(stopKey("c1", "str. columna 5"));
    expect(stopKey("c1", "str. Columna 5")).not.toBe(stopKey("c1", "str. Columna 6"));
    expect(stopKey("c1", null)).not.toBe(stopKey("c2", null));
  });
});
