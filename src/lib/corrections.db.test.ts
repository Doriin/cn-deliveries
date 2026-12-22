import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * What a correction does to the money, against a real database. Runs only with TEST_DATABASE_URL, a separate copy of the database
 * with the migrations applied; never the working one.
 */
const url = vi.hoisted(() => {
  const test = process.env.TEST_DATABASE_URL;
  if (test && /\/cn_tms(\?|$)/.test(test)) throw new Error("TEST_DATABASE_URL must be a copy, not cn_tms");
  if (test) process.env.DATABASE_URL = test;
  return test;
});

describe.skipIf(!url)("corrections and the money", async () => {
  if (!url) return;
  const { db } = await import("./db");
  const { ActionError, changeStatus, createShipment, fixPayment, recordCodAndChangeStatus, settleLateStep, undoLastStatus, updateShipment } = await import("./shipments");
  const { loadAccounts, recordEntry } = await import("./clientAccounts");
  const { cashHeld, receiveCash } = await import("./cash");
  const { takeStep } = await import("./courierStep");

  const tag = `fix-test-${Date.now()}`;
  let client: { id: string };
  let driver: { id: string };
  let office: { id: string };

  const user = (name: string, role: "COURIER" | "DISPATCHER") => db.user.create({ data: { email: `${tag}-${name}@example.test`, name, passwordHash: "-", role } });
  const details = (codAmount: number) => ({ clientId: client.id, recipientName: "Ana Test", recipientPhone: "+373 60 000 000", recipientAddress: "Str. Test 1", weightGrams: 1000, pieces: 1, type: "PARCEL" as const, codAmount, courierId: driver.id });
  const step = async (id: string, to: "PICKED_UP" | "OUT_FOR_DELIVERY" | "LOST" | "ON_HOLD" | "RETURNED" | "AT_WAREHOUSE") => changeStatus({ shipmentId: id, to, reason: to === "ON_HOLD" ? "DAMAGED" : null, note: "test", userId: office.id });
  const outForDelivery = async (cod: number) => {
    const s = await createShipment(details(cod));
    for (const to of ["PICKED_UP", "OUT_FOR_DELIVERY"] as const) expect(await step(s.id, to)).toBeNull();
    return s;
  };
  const delivered = async (cod: number, method: "CASH_NO_RECEIPT" | "CARD" = "CASH_NO_RECEIPT") => {
    const s = await outForDelivery(cod);
    expect(await recordCodAndChangeStatus({ shipmentId: s.id, amount: cod, method, courierId: driver.id, userId: driver.id }, { shipmentId: s.id, to: "DELIVERED", userId: driver.id })).toBeNull();
    return s;
  };
  const now = (id: string) =>
    db.shipment.findUniqueOrThrow({ where: { id }, include: { events: { orderBy: { createdAt: "asc" } }, codPayments: true, changes: { orderBy: { createdAt: "asc" } }, entries: { orderBy: { createdAt: "asc" } } } });
  const undo = async (id: string, reason = "s-a găsit") => undoLastStatus({ shipmentId: id, eventId: (await now(id)).events.findLast((e) => !e.undoneAt)!.id, reason, userId: office.id });
  const compensate = (id: string, amount: number) => recordEntry({ clientId: client.id, kind: "COMPENSATION", amount, shipmentId: id, userId: office.id });
  const balance = async () => (await loadAccounts({ id: client.id }))[0]!.balance;
  const held = async () => (await cashHeld(driver.id)).get(driver.id)?.amount ?? 0;
  const code = (e: unknown) => (e instanceof ActionError ? e.code : e);

  beforeAll(async () => {
    client = await db.client.create({ data: { name: tag, phone: "+373 60 000 001" } });
    [driver, office] = await Promise.all([user("driver", "COURIER"), user("office", "DISPATCHER")]);
  });
  afterAll(async () => {
    await db.shipment.deleteMany({ where: { clientId: client.id } });
    await db.client.delete({ where: { id: client.id } });
    await db.cashHandover.deleteMany({ where: { courierId: driver.id } });
    await db.user.deleteMany({ where: { id: { in: [driver.id, office.id] } } });
    await db.$disconnect();
  });

  describe("a lost parcel that was found", () => {
    it("takes its compensation back, so the client gets the COD only", async () => {
      const before = await balance();
      const s = await outForDelivery(50_000);
      await step(s.id, "LOST");
      expect(await compensate(s.id, 40_000)).toBeNull();
      expect(await balance()).toBe(before + 40_000);
      expect(await undo(s.id)).toBeNull();
      const after = await now(s.id);
      expect(after.status).toBe("OUT_FOR_DELIVERY");
      expect(after.entries).toMatchObject([{ amount: 40_000 }, { amount: -40_000, note: "s-a găsit", recordedById: office.id, reversalOfId: after.entries[0]!.id }]);
      expect(await balance()).toBe(before);
    });
    it("can be lost and compensated again", async () => {
      const s = await outForDelivery(50_000);
      await step(s.id, "LOST");
      await compensate(s.id, 40_000);
      await undo(s.id);
      await step(s.id, "LOST");
      expect(await compensate(s.id, 45_000)).toBeNull();
      expect((await now(s.id)).entries.map((e) => e.amount)).toEqual([40_000, -40_000, 45_000]);
    });
    it("leaves alone a compensation the office cancelled itself, or that was never written", async () => {
      const { cancelEntry } = await import("./clientAccounts");
      const s = await outForDelivery(0);
      await step(s.id, "LOST");
      await compensate(s.id, 10_000);
      await cancelEntry({ entryId: (await now(s.id)).entries[0]!.id, reason: "greșit", userId: office.id });
      expect(await undo(s.id)).toBeNull();
      expect((await now(s.id)).entries.map((e) => e.amount)).toEqual([10_000, -10_000]);
      const plain = await outForDelivery(0);
      await step(plain.id, "LOST");
      expect(await undo(plain.id)).toBeNull();
      expect((await now(plain.id)).entries).toEqual([]);
    });
    it("never keeps a compensation written at the same moment", async () => {
      for (let i = 0; i < 6; i++) {
        const s = await outForDelivery(0);
        await step(s.id, "LOST");
        await Promise.all([undo(s.id), compensate(s.id, 10_000)]);
        const after = await now(s.id);
        expect(after.status).toBe("OUT_FOR_DELIVERY");
        expect(after.entries.reduce((a, e) => a + e.amount, 0)).toBe(0);
      }
    });
    it("also when the driver, without signal, had delivered it", async () => {
      const before = await balance();
      const s = await outForDelivery(0);
      await step(s.id, "LOST");
      await compensate(s.id, 10_000);
      const form = new FormData();
      for (const [k, v] of Object.entries({ id: s.id, to: "REFUSED", reason: "CHANGED_MIND", seen: "OUT_FOR_DELIVERY", late: "1", ago: "3600000" })) form.set(k, v);
      expect(await takeStep(driver.id, form)).toMatchObject({ ok: true, held: true });
      const waiting = await db.lateStep.findFirstOrThrow({ where: { shipmentId: s.id } });
      expect(await settleLateStep({ id: waiting.id, decision: "DRIVER", userId: office.id })).toBeNull();
      const after = await now(s.id);
      expect(after.status).toBe("REFUSED");
      expect(after.entries).toMatchObject([{ amount: 10_000 }, { amount: -10_000, note: null }]);
      expect(await balance()).toBe(before);
    });
  });

  describe("a wrong COD", () => {
    it("is corrected on a delivered order together with its payment", async () => {
      const [owed, cash] = [await balance(), await held()];
      const s = await delivered(124_000);
      await updateShipment(s.id, details(100_000), office.id);
      let after = await now(s.id);
      expect(after).toMatchObject({ codAmount: 100_000, codPayments: [{ amount: 100_000, method: "CASH_NO_RECEIPT" }] });
      expect(after.changes.map((c) => c.kind)).toEqual(["PAYMENT_EDITED", "DETAILS"]);
      expect([await held(), await balance()]).toEqual([cash + 100_000, owed + 100_000]);
      await updateShipment(s.id, details(130_000), office.id);
      after = await now(s.id);
      expect(after).toMatchObject({ codAmount: 130_000, codPayments: [{ amount: 130_000 }] });
      await updateShipment(s.id, details(0), office.id);
      after = await now(s.id);
      expect(after).toMatchObject({ status: "DELIVERED", codAmount: 0, codPayments: [] });
      expect([await held(), await balance()]).toEqual([cash, owed]);
    });
    it("stays once the office has the cash, and the order keeps everything as it was", async () => {
      const s = await delivered(20_000);
      const amount = await held();
      expect(await receiveCash({ courierId: driver.id, receivedById: office.id, expected: amount })).toBeNull();
      await expect(updateShipment(s.id, { ...details(15_000), recipientName: "Alt nume" }, office.id).catch(code)).resolves.toBe("codSettled");
      expect(await now(s.id)).toMatchObject({ codAmount: 20_000, recipientName: "Ana Test", codPayments: [{ amount: 20_000 }] });
      await updateShipment(s.id, { ...details(20_000), recipientName: "Alt nume" }, office.id);
      expect((await now(s.id)).recipientName).toBe("Alt nume");
    });
    it("is not a way to raise a payment above it", async () => {
      const s = await delivered(124_000);
      const [pay] = (await now(s.id)).codPayments;
      expect(await fixPayment({ paymentId: pay!.id, next: { amount: 6_200_000, method: "CASH_NO_RECEIPT", receiptNo: null }, userId: office.id })).toBe("paymentOverCod");
      expect(await fixPayment({ paymentId: pay!.id, next: { amount: 124_000, method: "CARD", receiptNo: null }, userId: office.id })).toBeNull();
      expect((await now(s.id)).codPayments).toMatchObject([{ amount: 124_000, method: "CARD" }]);
    });
  });

  describe("an order blocked before pickup", () => {
    const send = (id: string, to: string) => {
      const form = new FormData();
      for (const [k, v] of Object.entries({ id, to, seen: "ON_HOLD" })) form.set(k, v);
      return takeStep(driver.id, form);
    };
    it("is never returned and charged", async () => {
      const s = await createShipment(details(0));
      await step(s.id, "ON_HOLD");
      const before = await balance();
      expect(await step(s.id, "RETURNED")).toBe("notPickedUp");
      expect(await send(s.id, "RETURNED")).toMatchObject({ error: "invalidTransition" });
      expect(await now(s.id)).toMatchObject({ status: "ON_HOLD" });
      expect(await balance()).toBe(before);
      expect(await send(s.id, "PICKED_UP")).toMatchObject({ ok: true });
      expect(await step(s.id, "ON_HOLD")).toBeNull();
      expect(await step(s.id, "RETURNED")).toBeNull();
    });
  });
});
