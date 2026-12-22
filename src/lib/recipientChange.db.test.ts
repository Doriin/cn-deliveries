import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ShipmentStatus } from "@prisma/client";
import { calendarDate, todayMD } from "./dates";

/**
 * What a recipient changes from the tracking page, against a real database. Runs only with TEST_DATABASE_URL, a separate copy
 * of the database with the migrations applied; never the working one.
 */
const url = vi.hoisted(() => {
  const test = process.env.TEST_DATABASE_URL;
  if (test && /\/cn_tms(\?|$)/.test(test)) throw new Error("TEST_DATABASE_URL must be a copy, not cn_tms");
  if (test) process.env.DATABASE_URL = test;
  return test;
});

describe.skipIf(!url)("a delivery changed by its recipient", async () => {
  if (!url) return;
  const { db } = await import("./db");
  const { changeByRecipient, changeStatus, createShipment, undoLastStatus } = await import("./shipments");
  const { recipientDays } = await import("./recipientChange");
  const { loadRecipientChanges } = await import("./claims");

  const tag = `recipient-test-${Date.now()}`;
  let client: { id: string };
  let driver: { id: string };

  const parcel = async (...steps: ShipmentStatus[]) => {
    const s = await createShipment({ clientId: client.id, recipientName: "Ana Test", recipientPhone: "+373 60 000 000", recipientAddress: "Str. Test 1", recipientLocality: "Chișinău", weightGrams: 1000, pieces: 1, type: "PARCEL", codAmount: 0, courierId: driver.id, notes: "Fragil" });
    for (const to of steps) expect(await changeStatus({ shipmentId: s.id, to, userId: driver.id, reason: to === "FAILED_ATTEMPT" ? "NO_ANSWER" : null })).toBeNull();
    return s;
  };
  const now = (id: string) => db.shipment.findUniqueOrThrow({ where: { id }, include: { events: { orderBy: { createdAt: "asc" } }, changes: true } });
  const [day, later] = recipientDays({ status: "AT_WAREHOUSE", pickedUp: true, desiredDate: null }, todayMD());
  const ask = (s: { trackingNo: string; trackKey: string }, i: Partial<{ day: string; address: string; note: string }>, key: string | null = s.trackKey) =>
    changeByRecipient({ trackingNo: s.trackingNo, key, day: null, address: null, note: null, ...i });

  beforeAll(async () => {
    client = await db.client.create({ data: { name: tag, feeMode: "DEDUCT_FROM_COD" } });
    driver = await db.user.create({ data: { email: `${tag}@example.test`, name: "one", passwordHash: "-", role: "COURIER" } });
  });
  afterAll(async () => {
    await db.shipment.deleteMany({ where: { clientId: client.id } });
    await db.client.delete({ where: { id: client.id } });
    await db.user.delete({ where: { id: driver.id } });
    await db.$disconnect();
  });

  it("is saved at once, keeps the price, the driver and the notes, and is written in the history", async () => {
    const s = await parcel("PICKED_UP", "AT_WAREHOUSE");
    expect(await ask(s, { day, address: "Str. Nouă 5", note: "Interfon 24" })).toBeNull();
    const after = await now(s.id);
    expect(after).toMatchObject({
      status: "AT_WAREHOUSE", desiredDate: calendarDate(day!), recipientAddress: "Str. Nouă 5", recipientNote: "Interfon 24",
      recipientLocality: "Chișinău", zoneId: s.zoneId, deliveryFee: s.deliveryFee, courierId: driver.id, notes: "Fragil",
    });
    expect(after.changes).toHaveLength(1);
    expect(after.changes[0]).toMatchObject({ kind: "RECIPIENT", userId: null, data: { desiredDate: [null, day], recipientAddress: ["Str. Test 1", "Str. Nouă 5"], recipientNote: [null, "Interfon 24"] } });
  });

  it("needs the parcel's key", async () => {
    const s = await parcel();
    expect(await ask(s, { note: "Salut" }, null)).toBe("notFound");
    expect(await ask(s, { note: "Salut" }, "0".repeat(s.trackKey.length))).toBe("notFound");
    expect(await changeByRecipient({ trackingNo: "CN-000000-0000", key: s.trackKey, day: null, address: null, note: "Salut" })).toBe("notFound");
    expect((await now(s.id)).recipientNote).toBeNull();
  });

  it("postpones a failed delivery to the day the recipient chose", async () => {
    const s = await parcel("PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT");
    expect(await ask(s, { day })).toBeNull();
    const after = await now(s.id);
    expect(after).toMatchObject({ status: "POSTPONED", desiredDate: calendarDate(day!), statusReason: null });
    expect(after.events.at(-1)).toMatchObject({ fromStatus: "FAILED_ATTEMPT", toStatus: "POSTPONED", userId: null });
    // The office can still take the step back.
    expect(await undoLastStatus({ shipmentId: s.id, eventId: after.events.at(-1)!.id, reason: "greșit" })).toBeNull();
    expect((await now(s.id)).status).toBe("FAILED_ATTEMPT");
  });

  it("sent twice is written once", async () => {
    const s = await parcel("PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "FAILED_ATTEMPT");
    expect(await Promise.all([ask(s, { day, note: "Interfon 24" }), ask(s, { day, note: "Interfon 24" })])).toEqual([null, null]);
    const after = await now(s.id);
    expect(after.changes).toHaveLength(1);
    expect(after.events.filter((e) => e.toStatus === "POSTPONED")).toHaveLength(1);
  });

  it("takes only a message once the driver set out", async () => {
    const s = await parcel("PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY");
    expect(await ask(s, { day })).toBe("recipientOnTheWay");
    expect(await ask(s, { note: "Sunați înainte" })).toBeNull();
    expect(await now(s.id)).toMatchObject({ status: "OUT_FOR_DELIVERY", desiredDate: null, recipientNote: "Sunați înainte" });
  });

  it("stops after a few changes", async () => {
    const s = await parcel();
    for (const note of ["1", "2", "3", "4", "5"]) expect(await ask(s, { note })).toBeNull();
    expect(await ask(s, { note: "6" })).toBe("recipientTooMany");
    expect((await now(s.id)).recipientNote).toBe("5");
  });

  it("is shown to the office that day: which parcel and what changed", async () => {
    const s = await parcel();
    expect(await ask(s, { day })).toBeNull();
    expect(await ask(s, { day: later, address: "Str. Nouă 5" })).toBeNull();
    const mine = (await loadRecipientChanges()).filter((c) => c.shipmentId === s.id);
    expect(mine).toEqual([{ shipmentId: s.id, trackingNo: s.trackingNo, who: "Ana Test", fields: ["desiredDate", "recipientAddress"] }]);
  });
});
