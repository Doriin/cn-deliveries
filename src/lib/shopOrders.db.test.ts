import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * What a client sees and changes after sending an order, against a real database. Runs only with TEST_DATABASE_URL, a separate
 * copy of the database with the migrations applied; never the working one.
 */
const url = vi.hoisted(() => {
  const test = process.env.TEST_DATABASE_URL;
  if (test && /\/cn_tms(\?|$)/.test(test)) throw new Error("TEST_DATABASE_URL must be a copy, not cn_tms");
  if (test) process.env.DATABASE_URL = test;
  return test;
});

describe.skipIf(!url)("orders from a shop", async () => {
  if (!url) return;
  const { db } = await import("./db");
  const { changeStatus, resolveSheetIssue, scheduleShipment, undoLastStatus } = await import("./shipments");
  const { createConnection, createFromShop, updateFromShop } = await import("./shopConnections");
  const { recordEntry } = await import("./clientAccounts");
  const { portalTabWhere } = await import("./shipmentFilters");
  const { parseShopOrder } = await import("./shopApi");
  const { addDays, calendarDate, todayMD } = await import("./dates");

  const tag = `shop-test-${Date.now()}`;
  let caller: Parameters<typeof createFromShop>[0];
  let office: { id: string };
  let ref = 0;

  const order = (over: Record<string, unknown> = {}, recipient: Record<string, unknown> = {}) => {
    const parsed = parseShopOrder(
      { externalRef: String(ref), externalNumber: `#${ref}`, codAmount: 250, parcel: { weightKg: 1.2, contents: "1 x Tricou" }, recipient: { name: "Ana Test", phone: "060 000 000", locality: "Chișinău", address: "str. Test 1", ...recipient }, ...over },
      todayMD(),
    );
    if ("code" in parsed) throw new Error(parsed.code);
    return parsed;
  };
  const sent = async () => {
    ref += 1;
    const r = await createFromShop(caller, order());
    if ("code" in r) throw new Error(r.code);
    return r.shipment;
  };
  const step = (id: string, to: "PICKED_UP" | "CANCELLED" | "LOST" | "OUT_FOR_DELIVERY") => changeStatus({ shipmentId: id, to, note: "test", userId: office.id });
  const now = (id: string) => db.shipment.findUniqueOrThrow({ where: { id }, include: { changes: true } });

  beforeAll(async () => {
    const client = await db.client.create({ data: { name: tag, phone: "+373 60 000 001", address: "str. Depozit 1" } });
    office = await db.user.create({ data: { email: `${tag}@example.test`, name: "office", passwordHash: "-", role: "DISPATCHER" } });
    const { conn } = await createConnection(client.id, "CUSTOM", null);
    caller = { ...conn, client };
  });
  afterAll(async () => {
    await db.clientEntry.deleteMany({ where: { clientId: caller.clientId } });
    await db.shipment.deleteMany({ where: { clientId: caller.clientId } });
    await db.shopConnection.deleteMany({ where: { clientId: caller.clientId } });
    await db.client.delete({ where: { id: caller.clientId } });
    await db.user.delete({ where: { id: office.id } });
    await db.$disconnect();
  });

  it("follows a change made in the shop until the courier picks the parcel up", async () => {
    const s = await sent();
    const r = await updateFromShop(caller, s.trackingNo, order({ codAmount: 180 }, { address: "str. Test 9" }));
    expect(r).toMatchObject({ change: "applied", shipment: { codAmount: 18_000, trackingNo: s.trackingNo } });
    const after = await now(s.id);
    expect(after).toMatchObject({ codAmount: 18_000, recipientAddress: "str. Test 9", recipientName: "Ana Test", sheetIssue: null });
    expect(after.changes).toMatchObject([{ kind: "SHOP", data: { codAmount: [25_000, 18_000], recipientAddress: ["str. Test 1", "str. Test 9"] } }]);
  });

  it("does the same when the shop only sends the order again", async () => {
    const s = await sent();
    expect(await createFromShop(caller, order())).toMatchObject({ created: false, change: "none", shipment: { id: s.id } });
    expect(await createFromShop(caller, order({ codAmount: 90 }))).toMatchObject({ created: false, change: "applied", shipment: { id: s.id, codAmount: 9_000 } });
  });

  it("keeps what the office corrected when the shop changes something else", async () => {
    const s = await sent();
    await db.shipment.update({ where: { id: s.id }, data: { recipientName: "Ana Corectat" } });
    expect(await updateFromShop(caller, s.trackingNo, order())).toMatchObject({ change: "none" });
    await updateFromShop(caller, s.trackingNo, order({ codAmount: 100 }));
    expect(await now(s.id)).toMatchObject({ recipientName: "Ana Corectat", codAmount: 10_000 });
  });

  it("only tells the office once the parcel is picked up, until the office has looked", async () => {
    const s = await sent();
    expect(await step(s.id, "PICKED_UP")).toBeNull();
    const before = await now(s.id);
    expect(await updateFromShop(caller, s.trackingNo, order({ codAmount: 180 }))).toMatchObject({ change: "review", shipment: { codAmount: 25_000 } });
    const flagged = await now(s.id);
    expect(flagged).toMatchObject({ codAmount: 25_000, sheetIssue: "CHANGED", sheetPending: { codAmount: 18_000 } });
    expect(flagged.updatedAt).toEqual(before.updatedAt);
    await resolveSheetIssue(s.id);
    expect(await updateFromShop(caller, s.trackingNo, order({ codAmount: 180 }))).toMatchObject({ change: "none" });
    expect(await now(s.id)).toMatchObject({ sheetIssue: null, codAmount: 25_000 });
  });

  it("clears the warning when the shop goes back to what we have", async () => {
    const s = await sent();
    await step(s.id, "PICKED_UP");
    await updateFromShop(caller, s.trackingNo, order({ codAmount: 180 }));
    expect(await updateFromShop(caller, s.trackingNo, order())).toMatchObject({ change: "none" });
    expect(await now(s.id)).toMatchObject({ sheetIssue: null, sheetPending: null });
  });

  it("does not let an older message undo a newer one", async () => {
    const s = await sent();
    const at = (hour: string, codAmount: number) => ({ ...order({ codAmount }), at: `2026-12-10T${hour}:00:00.000Z` });
    expect(await updateFromShop(caller, s.trackingNo, at("09", 180))).toMatchObject({ change: "applied" });
    expect(await updateFromShop(caller, s.trackingNo, at("08", 300))).toMatchObject({ change: "none" });
    expect(await now(s.id)).toMatchObject({ codAmount: 18_000 });
  });

  it("says so when the order is closed or cancelled here", async () => {
    const s = await sent();
    await step(s.id, "CANCELLED");
    expect(await updateFromShop(caller, s.trackingNo, order({ codAmount: 180 }))).toEqual({ code: "tooLateToChange" });
    expect(await createFromShop(caller, order())).toEqual({ code: "orderCancelled" });
    expect(await updateFromShop(caller, "CN-000000-0000", order())).toEqual({ code: "notFound" });
  });

  it("does not put personal data back on an order they were removed from", async () => {
    const s = await sent();
    await step(s.id, "CANCELLED");
    await db.shipment.update({ where: { id: s.id }, data: { sheetInput: Prisma.DbNull, personalDataRemovedAt: new Date() } });
    expect(await updateFromShop(caller, s.trackingNo, order())).toMatchObject({ change: "none" });
    expect(await now(s.id)).toMatchObject({ sheetInput: null });
  });

  it("shows a lost parcel among the client's problems until its compensation is in the account", async () => {
    const s = await sent();
    const problems = () => db.shipment.count({ where: { AND: [{ clientId: caller.clientId, id: s.id }, portalTabWhere("PROBLEMS")] } });
    await step(s.id, "PICKED_UP");
    expect(await problems()).toBe(0);
    await step(s.id, "LOST");
    expect(await problems()).toBe(1);
    expect(await recordEntry({ clientId: caller.clientId, kind: "COMPENSATION", amount: 25_000, shipmentId: s.id, userId: office.id })).toBeNull();
    expect(await problems()).toBe(0);
    const last = await db.statusEvent.findFirstOrThrow({ where: { shipmentId: s.id }, orderBy: { createdAt: "desc" } });
    expect(await undoLastStatus({ shipmentId: s.id, eventId: last.id, reason: "test", userId: office.id })).toBeNull();
    await step(s.id, "LOST");
    expect(await problems()).toBe(1);
  });

  it("does not plan a delivery on a day that has passed", async () => {
    const s = await sent();
    const plan = (day: string) => scheduleShipment(s.id, { courierId: null, desiredDate: calendarDate(day) }, office.id);
    expect(await plan(addDays(todayMD(), -1))).toBe("invalidDate");
    expect(await plan(todayMD())).toBeNull();
  });
});
