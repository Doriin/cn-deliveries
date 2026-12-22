import { readdirSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newSendKey } from "./sendKey";

/**
 * The same form sent twice (the answer to the first send was lost) through the code that saves it and a real database.
 * Runs only with TEST_DATABASE_URL, a separate copy of the database with the migrations applied; never the working one.
 */
const url = vi.hoisted(() => {
  const test = process.env.TEST_DATABASE_URL;
  if (test && /\/cn_tms(\?|$)/.test(test)) throw new Error("TEST_DATABASE_URL must be a copy, not cn_tms");
  if (test) {
    process.env.DATABASE_URL = test;
    process.env.UPLOAD_DIR = `${process.env.TMPDIR ?? "/tmp"}/cn-form-send-${process.pid}`;
  }
  return test;
});
const signedIn = vi.hoisted(() => ({ user: null as unknown, client: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth", () => ({
  COURIER_APP_ROLES: ["COURIER"],
  OFFICE_ROLES: ["ADMIN"],
  requireUser: async () => signedIn.user,
  requireClient: async () => ({ user: signedIn.user, client: signedIn.client }),
}));

const form = (fields: Record<string, string | File>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

describe.skipIf(!url)("a form sent twice", async () => {
  if (!url) return;
  const { db } = await import("./db");
  const { createShipment, changeStatus } = await import("./shipments");
  const { loadAccounts } = await import("./clientAccounts");
  const { takeStep } = await import("./courierStep");
  const step = (fields: Record<string, string | File>) => takeStep(courier.id, form(fields)).then((r) => ("ok" in r ? { ok: r.ok } : r));
  const { payClient } = await import("@/app/actions/accounts");
  const { addRefuel } = await import("@/app/actions/fuel");
  const { saveOrder } = await import("@/app/actions/portal");
  const { default: sharp } = await import("sharp");

  const tag = `send-test-${Date.now()}`;
  let client: { id: string };
  let courier: { id: string };
  let other: { id: string };
  let vehicle: { id: string };
  let jpeg: File;

  const driver = (name: string) => db.user.create({ data: { email: `${tag}-${name}@example.test`, name, passwordHash: "-", role: "COURIER" } });
  const parcel = async (codAmount = 0) => {
    const s = await createShipment({ clientId: client.id, recipientName: "Ana Test", recipientPhone: "+373 60 000 000", recipientAddress: "Str. Test 1", weightGrams: 1000, pieces: 1, type: "PARCEL", codAmount, courierId: courier.id });
    for (const to of ["PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY"] as const) expect(await changeStatus({ shipmentId: s.id, to, userId: courier.id })).toBeNull();
    return s;
  };
  const steps = (shipmentId: string, toStatus: "FAILED_ATTEMPT" | "DELIVERED") => db.statusEvent.count({ where: { shipmentId, toStatus } });
  const files = () => readdirSync(process.env.UPLOAD_DIR!, { recursive: true }).filter((f) => /\.(jpg|png)$/.test(String(f))).length;

  beforeAll(async () => {
    client = await db.client.create({ data: { name: tag, address: "Str. Clientului 1", feeMode: "DEDUCT_FROM_COD" } });
    [courier, other] = await Promise.all([driver("one"), driver("two")]);
    vehicle = await db.vehicle.create({ data: { plate: tag, name: "Test" } });
    jpeg = new File([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).jpeg().toBuffer())], "photo.jpg", { type: "image/jpeg" });
  });
  beforeEach(() => {
    signedIn.user = { ...courier, role: "COURIER" };
    signedIn.client = { ...client, address: "Str. Clientului 1" };
  });
  afterAll(async () => {
    const people = { in: [courier.id, other.id] };
    await db.refuel.deleteMany({ where: { vehicleId: vehicle.id } });
    await db.vehicle.delete({ where: { id: vehicle.id } });
    await db.clientPayout.deleteMany({ where: { clientId: client.id } });
    await db.shipment.deleteMany({ where: { clientId: client.id } });
    await db.client.delete({ where: { id: client.id } });
    await db.user.deleteMany({ where: { id: people } });
    await db.$disconnect();
  });

  it("records one failed attempt and gives the first answer again", async () => {
    const s = await parcel();
    const send = { id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", sendKey: newSendKey() };
    expect(await step(send)).toEqual({ ok: true });
    expect(await step(send)).toEqual({ ok: true });
    expect(await steps(s.id, "FAILED_ATTEMPT")).toBe(1);
  });

  it("records one step when both sends arrive together", async () => {
    const s = await parcel();
    const send = { id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", sendKey: newSendKey() };
    expect(await Promise.all([step(send), step(send), step(send)])).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(await steps(s.id, "FAILED_ATTEMPT")).toBe(1);
  });

  it("says so when the second send holds something else, and records nothing more", async () => {
    const s = await parcel();
    const sendKey = newSendKey();
    await step({ id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", sendKey });
    expect(await step({ id: s.id, to: "FAILED_ATTEMPT", reason: "ABSENT", sendKey })).toEqual({ error: "alreadySaved" });
    expect(await steps(s.id, "FAILED_ATTEMPT")).toBe(1);
  });

  it("still records a second attempt made on purpose", async () => {
    const s = await parcel();
    for (let i = 0; i < 2; i++) expect(await step({ id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", sendKey: newSendKey() })).toEqual({ ok: true });
    expect(await steps(s.id, "FAILED_ATTEMPT")).toBe(2);
  });

  it("delivers once, with one payment and one photo", async () => {
    const s = await parcel(25_000);
    const send = { id: s.id, to: "DELIVERED", receivedBy: "Ana", photo: jpeg, codSeen: "25000", codAmount: "250", codMethod: "CASH_NO_RECEIPT", sendKey: newSendKey() };
    expect(await step(send)).toEqual({ ok: true });
    const kept = files();
    expect(await step(send)).toEqual({ ok: true });
    expect(await steps(s.id, "DELIVERED")).toBe(1);
    expect(await db.codPayment.count({ where: { shipmentId: s.id } })).toBe(1);
    expect(files()).toBe(kept);
  });

  it("leaves no photo behind for a delivery sent twice at once", async () => {
    const s = await parcel();
    const before = files();
    const send = { id: s.id, to: "DELIVERED", receivedBy: "Ana", photo: jpeg, codSeen: "0", sendKey: newSendKey() };
    expect(await Promise.all([step(send), step(send)])).toEqual([{ ok: true }, { ok: true }]);
    expect(await steps(s.id, "DELIVERED")).toBe(1);
    expect(files()).toBe(before + 1);
  });

  it("does not use the key up when the send was refused", async () => {
    const s = await parcel();
    const sendKey = newSendKey();
    expect(await step({ id: s.id, to: "DELIVERED", receivedBy: "", photo: jpeg, codSeen: "0", sendKey })).toEqual({ error: "receivedByRequired" });
    expect(await step({ id: s.id, to: "DELIVERED", receivedBy: "Ana", photo: jpeg, codSeen: "0", sendKey })).toEqual({ ok: true });
  });

  it("pays a client part of their money once", async () => {
    const s = await parcel(50_000);
    await step({ id: s.id, to: "DELIVERED", receivedBy: "Ana", photo: jpeg, codSeen: "50000", codAmount: "500", codMethod: "CASH_NO_RECEIPT" });
    const payable = async () => String((await loadAccounts({ id: client.id }))[0]!.payable);
    const paid = () => db.clientPayout.count({ where: { clientId: client.id } });
    const sendKey = newSendKey();
    const signature = `data:image/png;base64,${(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).png().toBuffer()).toString("base64")}`;
    const signed = { clientId: client.id, receivedBy: "Ion Client", signature };
    const before = files();
    expect(await payClient({}, form({ ...signed, amount: "100", expected: await payable(), sendKey }))).toEqual({ ok: true });
    // The screen shows the new balance already, but the driver was told it was not saved and taps again.
    expect(await payClient({}, form({ ...signed, amount: "100", expected: await payable(), sendKey }))).toEqual({ ok: true });
    expect(await paid()).toBe(1);
    expect(await payClient({}, form({ ...signed, amount: "120", expected: await payable(), sendKey }))).toEqual({ error: "alreadySaved" });
    expect(await payClient({}, form({ ...signed, amount: "100", expected: await payable(), sendKey: newSendKey() }))).toEqual({ ok: true });
    expect(await paid()).toBe(2);
    expect(files()).toBe(before + 2);
  });

  it("records one refuel, also when both sends arrive together", async () => {
    const send = { vehicleId: vehicle.id, liters: "40", amount: "900", photo: jpeg, sendKey: newSendKey() };
    const before = files();
    expect(await Promise.all([addRefuel({}, form(send)), addRefuel({}, form(send))])).toEqual([{ ok: true }, { ok: true }]);
    expect(await addRefuel({}, form(send))).toEqual({ ok: true });
    expect(await db.refuel.count({ where: { vehicleId: vehicle.id } })).toBe(1);
    expect(files()).toBe(before + 1);
  });

  it("keeps each person's keys apart", async () => {
    const send = { vehicleId: vehicle.id, liters: "41", amount: "901", photo: jpeg, sendKey: newSendKey() };
    await addRefuel({}, form(send));
    signedIn.user = { ...other, role: "COURIER" };
    expect(await addRefuel({}, form(send))).toEqual({ ok: true });
    expect(await db.refuel.count({ where: { vehicleId: vehicle.id, amount: 90_100 } })).toBe(2);
  });

  it("creates one order from the client portal and opens it again", async () => {
    const order = { recipientName: "Ion Test", recipientPhone: "+373 60 111 111", recipientAddress: "Str. Nouă 2", recipientLocality: "Chișinău", weightKg: "1", pieces: "1", codAmount: "0" };
    const orders = () => db.shipment.count({ where: { clientId: client.id, source: "PORTAL" } });
    const sendKey = newSendKey();
    const first = await saveOrder({}, form({ ...order, sendKey }));
    expect(first.nextPath).toMatch(/^\/portal\/orders\/\w+\?created=1$/);
    expect(await saveOrder({}, form({ ...order, sendKey }))).toEqual(first);
    expect(await orders()).toBe(1);

    // The kept draft was turned into another order: the client learns the first one arrived, and can send this one.
    const another = { ...order, recipientName: "Maria Test" };
    const refused = await saveOrder({}, form({ ...another, sendKey }));
    expect(refused.error).toBe("orderAlreadySent");
    expect(refused.details?.[0]).toMatch(/^CN-\d{6}-\d+, Ion Test$/);
    expect(await orders()).toBe(1);
    expect((await saveOrder({}, form({ ...another, sendKey: newSendKey() }))).nextPath).toBeTruthy();
    expect(await orders()).toBe(2);
  });
});
