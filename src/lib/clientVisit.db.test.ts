import { existsSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ShipmentStatus } from "@prisma/client";
import { newSendKey } from "./sendKey";

/**
 * What a driver leaves with a client: cash and returns, both signed for. Against a real database: runs only with
 * TEST_DATABASE_URL, a separate copy of the database with the migrations applied; never the working one.
 */
const url = vi.hoisted(() => {
  const test = process.env.TEST_DATABASE_URL;
  if (test && /\/cn_tms(\?|$)/.test(test)) throw new Error("TEST_DATABASE_URL must be a copy, not cn_tms");
  if (test) {
    process.env.DATABASE_URL = test;
    process.env.UPLOAD_DIR = `${process.env.TMPDIR ?? "/tmp"}/cn-client-visit-${process.pid}`;
  }
  return test;
});

describe.skipIf(!url)("at a client", async () => {
  if (!url) return;
  const { db } = await import("./db");
  const { changeStatus, createShipment, recordCodAndChangeStatus } = await import("./shipments");
  const { lastReceiver, leaveCash, visitBatch } = await import("./clientVisit");
  const { takeStep } = await import("./courierStep");
  const { fileOwner } = await import("./fileAccess");
  const { removeOldPersonalData } = await import("./retention");
  const { default: sharp } = await import("sharp");

  const tag = `visit-test-${Date.now()}`;
  let client: { id: string };
  let driver: { id: string };
  let signature: string;

  const parcel = async (codAmount: number, ...steps: ShipmentStatus[]) => {
    const s = await createShipment({ clientId: client.id, recipientName: "Ana Test", recipientPhone: "+373 60 000 000", recipientAddress: "Str. Test 1", weightGrams: 1000, pieces: 1, type: "PARCEL", codAmount, courierId: driver.id });
    for (const to of steps) expect(await changeStatus({ shipmentId: s.id, to, userId: driver.id, reason: to === "REFUSED" ? "CHANGED_MIND" : null })).toBeNull();
    return s;
  };
  const returning = () => parcel(0, "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "REFUSED", "RETURNING");
  /** A delivered parcel: money to leave with the client. */
  const collected = async (codAmount: number) => {
    const s = await parcel(codAmount, "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY");
    expect(await recordCodAndChangeStatus({ shipmentId: s.id, amount: codAmount, method: "CASH_NO_RECEIPT", courierId: driver.id, userId: driver.id }, { shipmentId: s.id, to: "DELIVERED", userId: driver.id })).toBeNull();
  };
  const form = (fields: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  };
  const events = (id: string) => db.statusEvent.findMany({ where: { shipmentId: id }, orderBy: { createdAt: "asc" } });
  const files = () => (existsSync(process.env.UPLOAD_DIR!) ? readdirSync(process.env.UPLOAD_DIR!, { recursive: true }).filter((f) => /\.png$/.test(String(f))).length : 0);
  const payouts = () => db.clientPayout.findMany({ where: { clientId: client.id }, orderBy: { createdAt: "asc" } });
  const payable = async () => (await (await import("./clientAccounts")).loadAccounts({ id: client.id }))[0]!.payable;

  beforeAll(async () => {
    client = await db.client.create({ data: { name: tag, address: "Str. Clientului 1", feeMode: "DEDUCT_FROM_COD" } });
    driver = await db.user.create({ data: { email: `${tag}@example.test`, name: "one", passwordHash: "-", role: "COURIER" } });
    signature = `data:image/png;base64,${(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).png().toBuffer()).toString("base64")}`;
  });
  afterAll(async () => {
    await db.clientPayout.deleteMany({ where: { clientId: client.id } });
    await db.shipment.deleteMany({ where: { clientId: client.id } });
    await db.client.delete({ where: { id: client.id } });
    await db.user.delete({ where: { id: driver.id } });
    await db.$disconnect();
    await rm(process.env.UPLOAD_DIR!, { recursive: true, force: true });
  });

  describe("cash", () => {
    const pay = async (fields: Record<string, string>, amount = 10_000) =>
      leaveCash(driver.id, { clientId: client.id, amount, expected: await payable(), note: null }, form({ sendKey: newSendKey(), ...fields }));

    it("is not recorded without the name and the signature of who took it", async () => {
      await collected(100_000);
      expect(await pay({ signature })).toEqual({ error: "receivedByRequired" });
      expect(await pay({ receivedBy: "Ion Client" })).toEqual({ error: "signatureRequired" });
      expect(await pay({ receivedBy: "Ion Client", signature: "data:image/png;base64,AAAA" })).toEqual({ error: "invalidFile" });
      expect(await payouts()).toHaveLength(0);
      expect(files()).toBe(0);
    });
    it("is recorded with them, once however many times it is sent", async () => {
      const sendKey = newSendKey();
      expect(await pay({ sendKey, receivedBy: " Ion Client ", signature })).toEqual({ ok: true });
      expect(await pay({ sendKey, receivedBy: " Ion Client ", signature })).toEqual({ ok: true });
      const [payout, ...more] = await payouts();
      expect(more).toHaveLength(0);
      expect(payout).toMatchObject({ amount: 10_000, courierId: driver.id, receivedBy: "Ion Client" });
      expect(existsSync(resolve(process.env.UPLOAD_DIR!, payout!.signaturePath!))).toBe(true);
      expect(files()).toBe(1);
    });
    it("leaves no file behind when the payment is refused", async () => {
      const before = files();
      expect(await pay({ receivedBy: "Ion Client", signature }, 99_000_000)).toMatchObject({ error: "payoutTooBig" });
      expect(files()).toBe(before);
    });
    it("shows the signature to the driver who took it and to that client", async () => {
      const path = (await payouts())[0]!.signaturePath!;
      expect(await fileOwner(path, { id: "x", role: "DISPATCHER", clientId: null })).toEqual({ kind: "payout", clientId: client.id, shown: true, driverId: driver.id });
    });
  });

  describe("returns", () => {
    it("are not given back without a name and a signature, and nothing else of the visit is saved", async () => {
      const [back, fresh] = [await returning(), await parcel(0, "CONFIRMED")];
      expect(await visitBatch(driver.id, "visit", [fresh.id, back.id], form({}))).toEqual({ error: "receivedByRequired" });
      expect(await visitBatch(driver.id, "visit", [fresh.id, back.id], form({ receivedBy: "Ion Client" }))).toEqual({ error: "signatureRequired" });
      expect((await events(back.id)).at(-1)!.toStatus).toBe("RETURNING");
      expect((await events(fresh.id)).at(-1)!.toStatus).toBe("CONFIRMED");
    });
    it("carry one signature for all of them; a parcel picked up at the same visit carries none", async () => {
      const [one, two, fresh] = [await returning(), await returning(), await parcel(0, "CONFIRMED")];
      expect(await visitBatch(driver.id, "visit", [one.id, fresh.id, two.id], form({ receivedBy: " Ion Client ", signature }))).toEqual({ ok: true, changed: false });
      const last = await Promise.all([one, two, fresh].map(async (s) => (await events(s.id)).at(-1)!));
      expect(last.map((e) => [e.toStatus, e.receivedBy])).toEqual([["RETURNED", "Ion Client"], ["RETURNED", "Ion Client"], ["PICKED_UP", null]]);
      expect(last[2]!.signaturePath).toBeNull();
      // A file for each parcel: clearing one a year later leaves the other's.
      expect(new Set([last[0]!.signaturePath, last[1]!.signaturePath, null]).size).toBe(3);
    });
    it("a visit with nothing to give back needs no signature", async () => {
      const fresh = await parcel(0, "CONFIRMED");
      expect(await visitBatch(driver.id, "visit", [fresh.id], form({}))).toEqual({ ok: true, changed: false });
    });
    it("one given back by itself needs them too", async () => {
      const s = await returning();
      const step = (fields: Record<string, string>) => takeStep(driver.id, form({ id: s.id, to: "RETURNED", seen: "RETURNING", sendKey: newSendKey(), ...fields }));
      expect(await step({})).toEqual({ error: "receivedByRequired" });
      expect(await step({ receivedBy: "Ion Client" })).toEqual({ error: "signatureRequired" });
      expect(await step({ receivedBy: "Ion Client", signature })).toMatchObject({ ok: true, held: false });
      const last = (await events(s.id)).at(-1)!;
      expect(last).toMatchObject({ toStatus: "RETURNED", receivedBy: "Ion Client" });
      expect(await fileOwner(last.signaturePath!, { id: "x", role: "CLIENT", clientId: client.id })).toMatchObject({ kind: "proof", shown: true });
    });
    it("the last person who signed for this client is offered next time", async () => {
      expect(await lastReceiver(client.id)).toBe("Ion Client");
      expect(await lastReceiver("nobody")).toBeNull();
    });
  });

  it("after 12 months the names and signatures are removed, the money stays", async () => {
    const [payout] = await payouts();
    const old = new Date(Date.now() - 400 * 864e5);
    await db.clientPayout.update({ where: { id: payout!.id }, data: { createdAt: old } });
    const s = await parcel(0, "PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY", "DELIVERED");
    await db.shipment.update({ where: { id: s.id }, data: { recipientNote: "Interfon 24", createdAt: old } });
    await db.shipmentChange.create({ data: { shipmentId: s.id, kind: "RECIPIENT", data: { recipientNote: [null, "Interfon 24"] } } });
    await db.statusEvent.updateMany({ where: { shipmentId: s.id }, data: { createdAt: old } });
    await removeOldPersonalData();
    expect((await payouts())[0]).toMatchObject({ amount: 10_000, receivedBy: null, signaturePath: null });
    expect(existsSync(resolve(process.env.UPLOAD_DIR!, payout!.signaturePath!))).toBe(false);
    const after = await db.shipment.findUniqueOrThrow({ where: { id: s.id }, include: { changes: true } });
    expect(after.recipientNote).toBeNull();
    expect(after.changes.at(-1)!.data).toEqual({ recipientNote: [null, null] });
  });
});
