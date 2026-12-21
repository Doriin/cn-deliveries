import { rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newSendKey } from "./sendKey";

/**
 * Steps a driver made without signal and that arrive later, against a real database. Runs only with TEST_DATABASE_URL, a
 * separate copy of the database with the migrations applied; never the working one.
 */
const url = vi.hoisted(() => {
  const test = process.env.TEST_DATABASE_URL;
  if (test && /\/cn_tms(\?|$)/.test(test)) throw new Error("TEST_DATABASE_URL must be a copy, not cn_tms");
  if (test) {
    process.env.DATABASE_URL = test;
    process.env.UPLOAD_DIR = `${process.env.TMPDIR ?? "/tmp"}/cn-late-step-${process.pid}`;
  }
  return test;
});

const HOUR = 3_600_000;

describe.skipIf(!url)("a step made without signal", async () => {
  if (!url) return;
  const { db } = await import("./db");
  const { assignCourier, changeStatus, createShipment, settleLateStep, undoLastStatus, updateShipment } = await import("./shipments");
  const { cashHeld } = await import("./cash");
  const { takeStep } = await import("./courierStep");
  const { default: sharp } = await import("sharp");

  const tag = `late-test-${Date.now()}`;
  let client: { id: string };
  let driver: { id: string };
  let other: { id: string };
  let office: { id: string };
  let jpeg: File;

  const user = (name: string, role: "COURIER" | "DISPATCHER") => db.user.create({ data: { email: `${tag}-${name}@example.test`, name, passwordHash: "-", role } });
  const details = (codAmount: number) => ({ clientId: client.id, recipientName: "Ana Test", recipientPhone: "+373 60 000 000", recipientAddress: "Str. Test 1", weightGrams: 1000, pieces: 1, type: "PARCEL" as const, codAmount, courierId: driver.id });
  /** Out for delivery since this morning. */
  const parcel = async (codAmount = 0) => {
    const s = await createShipment(details(codAmount));
    for (const to of ["PICKED_UP", "AT_WAREHOUSE", "OUT_FOR_DELIVERY"] as const) expect(await changeStatus({ shipmentId: s.id, to, userId: driver.id })).toBeNull();
    await db.$executeRaw`UPDATE "StatusEvent" SET "createdAt" = "createdAt" - interval '6 hours' WHERE "shipmentId" = ${s.id}`;
    return s;
  };
  const send = (fields: Record<string, string | File>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ seen: "OUT_FOR_DELIVERY", sendKey: newSendKey(), late: "1", ago: String(2 * HOUR), ...fields })) fd.set(k, v);
    return takeStep(driver.id, fd);
  };
  const delivered = (id: string, cod = 0): Record<string, string | File> => ({
    id, to: "DELIVERED", receivedBy: "Ana", photo: jpeg, codSeen: String(cod), ...(cod && { codAmount: String(cod / 100), codMethod: "CASH_NO_RECEIPT" }),
  });
  const now = (id: string) => db.shipment.findUniqueOrThrow({ where: { id }, include: { events: { orderBy: { createdAt: "asc" } }, codPayments: true, lateSteps: { orderBy: { madeAt: "asc" } } } });
  const about = (d: Date, hoursAgo: number) => Math.abs(d.getTime() - (Date.now() - hoursAgo * HOUR)) < 60_000;

  beforeAll(async () => {
    client = await db.client.create({ data: { name: tag, address: "Str. Clientului 1", feeMode: "DEDUCT_FROM_COD" } });
    [driver, other, office] = await Promise.all([user("one", "COURIER"), user("two", "COURIER"), user("office", "DISPATCHER")]);
    jpeg = new File([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).jpeg().toBuffer())], "photo.jpg", { type: "image/jpeg" });
  });
  afterAll(async () => {
    await db.shipment.deleteMany({ where: { clientId: client.id } });
    await db.client.delete({ where: { id: client.id } });
    await db.user.deleteMany({ where: { id: { in: [driver.id, other.id, office.id] } } });
    await db.$disconnect();
    await rm(process.env.UPLOAD_DIR!, { recursive: true, force: true });
  });

  it("is recorded at the time the driver made it, with the money", async () => {
    const s = await parcel(25_000);
    expect(await send(delivered(s.id, 25_000))).toMatchObject({ ok: true, held: false });
    const after = await now(s.id);
    const last = after.events.at(-1)!;
    expect(after.status).toBe("DELIVERED");
    expect(about(last.createdAt, 2)).toBe(true);
    expect(about(last.arrivedAt!, 0)).toBe(true);
    expect(after.deliveredAt).toEqual(last.createdAt);
    expect(after.codPayments.map((p) => [p.amount, p.collectedAt.getTime()])).toEqual([[25_000, last.createdAt.getTime()]]);
  });

  it("keeps the current time for one sent at once", async () => {
    const s = await parcel();
    expect(await send({ id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", late: "", ago: "800" })).toMatchObject({ ok: true });
    const last = (await now(s.id)).events.at(-1)!;
    expect(last.arrivedAt).toBeNull();
    expect(about(last.createdAt, 0)).toBe(true);
  });

  it("never comes before the step it follows, whatever the phone's clock says", async () => {
    const s = await parcel();
    expect(await send({ id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", ago: String(48 * HOUR) })).toMatchObject({ ok: true });
    const { events, status } = await now(s.id);
    expect(status).toBe("FAILED_ATTEMPT");
    expect(events.at(-1)!.toStatus).toBe("FAILED_ATTEMPT");
  });

  it("records a failed attempt and the delivery after it, both made without signal", async () => {
    const s = await parcel(10_000);
    await send({ id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", ago: String(3 * HOUR) });
    expect(await send({ ...delivered(s.id, 10_000), seen: "FAILED_ATTEMPT", ago: String(HOUR) })).toMatchObject({ ok: true, held: false });
    const { events, codPayments } = await now(s.id);
    expect(events.slice(-3).map((e) => e.toStatus)).toEqual(["FAILED_ATTEMPT", "OUT_FOR_DELIVERY", "DELIVERED"]);
    expect(codPayments).toHaveLength(1);
  });

  it("still tells the driver at the door that the amount changed", async () => {
    const s = await parcel(25_000);
    await updateShipment(s.id, details(30_000), office.id);
    expect(await send({ ...delivered(s.id, 25_000), late: "", ago: "0" })).toEqual({ error: "codChanged" });
    expect((await now(s.id)).lateSteps).toHaveLength(0);
  });

  it("waits for the office once, when the parcel changed meanwhile, and changes nothing on it", async () => {
    const s = await parcel(25_000);
    await updateShipment(s.id, details(30_000), office.id);
    const same = { ...delivered(s.id, 25_000), sendKey: newSendKey() };
    expect(await send(same)).toMatchObject({ ok: true, held: true });
    expect(await send(same)).toMatchObject({ ok: true, held: true });
    const after = await now(s.id);
    expect(after).toMatchObject({ status: "OUT_FOR_DELIVERY", codAmount: 30_000, codPayments: [] });
    expect(after.lateSteps).toHaveLength(1);
    expect(after.lateSteps[0]).toMatchObject({ problem: "codChanged", seenStatus: "OUT_FOR_DELIVERY", toStatus: "DELIVERED", receivedBy: "Ana", codSeen: 25_000, codAmount: 25_000, codMethod: "CASH_NO_RECEIPT", decision: null });
    expect(after.lateSteps[0]!.photoPath).toBeTruthy();
    expect(about(after.lateSteps[0]!.madeAt, 2)).toBe(true);
  });

  it("names what changed: the driver, the status, a cancelled order", async () => {
    const moved = await parcel();
    await assignCourier([moved.id], other.id, office.id);
    await send(delivered(moved.id));
    expect((await now(moved.id)).lateSteps[0]!.problem).toBe("notYourParcel");

    const failed = await parcel();
    await changeStatus({ shipmentId: failed.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", userId: office.id });
    // The driver could go from here to delivered, but did not know that the office had written a failed attempt.
    await send(delivered(failed.id));
    expect(await now(failed.id)).toMatchObject({ status: "FAILED_ATTEMPT", lateSteps: [{ problem: "statusChanged" }] });

    const cancelled = await createShipment(details(0));
    await changeStatus({ shipmentId: cancelled.id, to: "CANCELLED", userId: office.id });
    await send({ id: cancelled.id, to: "ON_HOLD", reason: "DAMAGED", seen: "NEW" });
    expect(await now(cancelled.id)).toMatchObject({ status: "CANCELLED", lateSteps: [{ problem: "statusChanged" }] });
  });

  it("keeps the step even if its photo cannot be read", async () => {
    const s = await parcel();
    const broken = new File([new Uint8Array([1, 2, 3])], "photo.jpg", { type: "image/jpeg" });
    expect(await send({ ...delivered(s.id), photo: broken })).toMatchObject({ ok: true, held: true });
    expect((await now(s.id)).lateSteps[0]).toMatchObject({ problem: "invalidFile", receivedBy: "Ana", photoPath: null });
  });

  it("refuses a step that names no real status", async () => {
    const s = await parcel();
    expect(await send({ id: s.id, to: "GONE" })).toEqual({ error: "invalidTransition" });
    expect(await send({ id: "nothing", to: "DELIVERED" })).toEqual({ error: "notFound" });
  });

  it("shows its photo to the office and to that driver only", async () => {
    const { canOpenFile, fileOwner } = await import("./fileAccess");
    const s = await parcel();
    await assignCourier([s.id], other.id, office.id);
    await send(delivered(s.id));
    const path = (await now(s.id)).lateSteps[0]!.photoPath!;
    const opens = async (viewer: { id: string; role: "COURIER" | "DISPATCHER" | "CLIENT"; clientId: string | null }) => canOpenFile(viewer, await fileOwner(path, viewer));
    expect(await opens({ id: office.id, role: "DISPATCHER", clientId: null })).toBe(true);
    expect(await opens({ id: driver.id, role: "COURIER", clientId: null })).toBe(true);
    expect(await opens({ id: other.id, role: "COURIER", clientId: null })).toBe(false);
    expect(await opens({ id: "someone", role: "CLIENT", clientId: client.id })).toBe(false);
  });

  it("loses its personal data together with the parcel", async () => {
    const { removeOldPersonalData } = await import("./retention");
    const { resolve } = await import("node:path");
    const { existsSync } = await import("node:fs");
    const s = await parcel();
    await assignCourier([s.id], other.id, office.id);
    await send({ ...delivered(s.id), note: "la vecina Maria" });
    const step = (await now(s.id)).lateSteps[0]!;
    const file = resolve(process.env.UPLOAD_DIR!, step.photoPath!);
    expect(existsSync(file)).toBe(true);
    await settleLateStep({ id: step.id, decision: "OFFICE", userId: office.id });
    await changeStatus({ shipmentId: s.id, to: "DELIVERED", userId: office.id });
    const old = new Date(Date.now() - 400 * 24 * HOUR);
    await db.shipment.update({ where: { id: s.id }, data: { createdAt: old } });
    await db.statusEvent.updateMany({ where: { shipmentId: s.id }, data: { createdAt: old } });
    await removeOldPersonalData();
    expect((await now(s.id)).lateSteps[0]).toMatchObject({ receivedBy: null, note: null, photoPath: null, signaturePath: null, toStatus: "DELIVERED" });
    expect(existsSync(file)).toBe(false);
  });

  describe("when the office decides", () => {
    const waiting = async (id: string) => (await now(id)).lateSteps.at(-1)!.id;

    it("leaves the parcel as it is", async () => {
      const s = await parcel();
      await assignCourier([s.id], other.id, office.id);
      await send(delivered(s.id));
      const id = await waiting(s.id);
      expect(await settleLateStep({ id, decision: "OFFICE", userId: office.id })).toBeNull();
      expect(await now(s.id)).toMatchObject({ status: "OUT_FOR_DELIVERY", courierId: other.id, lateSteps: [{ decision: "OFFICE", decidedById: office.id }] });
      expect(await settleLateStep({ id, decision: "DRIVER", userId: office.id })).toBe("lateDecided");
    });

    it("gives the parcel back to the driver who delivered it, with the cash", async () => {
      const s = await parcel(20_000);
      await assignCourier([s.id], other.id, office.id);
      await send(delivered(s.id, 20_000));
      const before = (await cashHeld(driver.id)).get(driver.id)?.amount ?? 0;
      expect(await settleLateStep({ id: await waiting(s.id), decision: "DRIVER", userId: office.id })).toBeNull();
      const after = await now(s.id);
      expect(after).toMatchObject({ status: "DELIVERED", courierId: driver.id });
      expect(after.events.at(-1)).toMatchObject({ toStatus: "DELIVERED", userId: driver.id, receivedBy: "Ana" });
      expect(about(after.deliveredAt!, 2)).toBe(true);
      expect((await cashHeld(driver.id)).get(driver.id)!.amount - before).toBe(20_000);
      const late = (await now(s.id)).lateSteps[0]!;
      // When it reached the office, not when the office decided.
      expect((await now(s.id)).events.at(-1)!.arrivedAt).toEqual(late.createdAt);
    });

    it("puts the amount the driver collected on the parcel, with a line in its history", async () => {
      const s = await parcel(25_000);
      await updateShipment(s.id, details(30_000), office.id);
      await send(delivered(s.id, 25_000));
      expect(await settleLateStep({ id: await waiting(s.id), decision: "DRIVER", userId: office.id })).toBeNull();
      expect(await now(s.id)).toMatchObject({ status: "DELIVERED", codAmount: 25_000, codPayments: [{ amount: 25_000 }] });
      expect(await db.shipmentChange.findFirst({ where: { shipmentId: s.id }, orderBy: { createdAt: "desc" } })).toMatchObject({ data: { codAmount: [30_000, 25_000] }, userId: office.id });
    });

    it("takes back what the office wrote meanwhile, and keeps it crossed out", async () => {
      const s = await parcel(15_000);
      await changeStatus({ shipmentId: s.id, to: "POSTPONED", newDate: new Date(Date.now() + 24 * HOUR), userId: office.id });
      await changeStatus({ shipmentId: s.id, to: "AT_WAREHOUSE", userId: office.id });
      await send(delivered(s.id, 15_000));
      expect(await settleLateStep({ id: await waiting(s.id), decision: "DRIVER", userId: office.id })).toBeNull();
      const after = await now(s.id);
      expect(after).toMatchObject({ status: "DELIVERED", desiredDate: null, codPayments: [{ amount: 15_000 }] });
      expect(after.events.filter((e) => e.undoneAt).map((e) => e.toStatus).sort()).toEqual(["AT_WAREHOUSE", "POSTPONED"]);
    });

    it("replaces a delivery the office wrote down itself, without counting the money twice", async () => {
      const s = await parcel(15_000);
      const { recordCodAndChangeStatus } = await import("./shipments");
      await recordCodAndChangeStatus({ shipmentId: s.id, amount: 15_000, method: "CASH_NO_RECEIPT", courierId: driver.id, userId: office.id }, { shipmentId: s.id, to: "DELIVERED", userId: office.id });
      await send(delivered(s.id, 15_000));
      expect((await now(s.id)).lateSteps[0]!.problem).toBe("statusChanged");
      expect(await settleLateStep({ id: await waiting(s.id), decision: "DRIVER", userId: office.id })).toBeNull();
      const after = await now(s.id);
      expect(after).toMatchObject({ status: "DELIVERED", codAmount: 15_000 });
      expect(after.codPayments).toHaveLength(1);
      expect(after.events.filter((e) => !e.undoneAt).at(-1)).toMatchObject({ userId: driver.id, receivedBy: "Ana" });
    });

    it("does not count money the office wrote down separately a second time", async () => {
      const s = await parcel(15_000);
      const { recordCod } = await import("./shipments");
      expect(await recordCod({ shipmentId: s.id, amount: 15_000, method: "CASH_NO_RECEIPT", courierId: driver.id, userId: office.id })).toBeNull();
      await send(delivered(s.id, 15_000));
      const id = await waiting(s.id);
      expect(await settleLateStep({ id, decision: "DRIVER", userId: office.id })).toBe("latePaid");
      const [payment] = (await now(s.id)).codPayments;
      await db.codPayment.delete({ where: { id: payment!.id } });
      expect(await settleLateStep({ id, decision: "DRIVER", userId: office.id })).toBeNull();
      expect(await now(s.id)).toMatchObject({ status: "DELIVERED", codAmount: 15_000, codPayments: [{ amount: 15_000 }] });
    });

    it("settles everything the driver did there in one go, in the order they did it", async () => {
      const s = await parcel(10_000);
      await assignCourier([s.id], other.id, office.id);
      await send({ id: s.id, to: "FAILED_ATTEMPT", reason: "NO_ANSWER", ago: String(3 * HOUR) });
      await send({ ...delivered(s.id, 10_000), seen: "FAILED_ATTEMPT", ago: String(HOUR) });
      expect(await settleLateStep({ id: await waiting(s.id), decision: "DRIVER", userId: office.id })).toBeNull();
      const after = await now(s.id);
      expect(after.events.filter((e) => !e.undoneAt).slice(-3).map((e) => e.toStatus)).toEqual(["FAILED_ATTEMPT", "OUT_FOR_DELIVERY", "DELIVERED"]);
      expect(after).toMatchObject({ status: "DELIVERED", codPayments: [{ amount: 10_000 }], lateSteps: [{ decision: "DRIVER" }, { decision: "DRIVER" }] });
    });

    it("changes nothing when the driver's step no longer fits, and leaves it waiting", async () => {
      const s = await parcel();
      await assignCourier([s.id], other.id, office.id);
      await send({ id: s.id, to: "REFUSED", reason: "CHANGED_MIND" });
      const id = await waiting(s.id);
      // The office takes back the trip itself: the parcel is at the warehouse and was never out.
      const last = (await now(s.id)).events.at(-1)!;
      expect(await undoLastStatus({ shipmentId: s.id, eventId: last.id, reason: "test", userId: office.id })).toBeNull();
      await changeStatus({ shipmentId: s.id, to: "RETURNING", userId: office.id });
      expect(await settleLateStep({ id, decision: "DRIVER", userId: office.id })).toBe("lateNoFit");
      expect(await now(s.id)).toMatchObject({ status: "RETURNING", courierId: other.id, lateSteps: [{ decision: null }] });
    });
  });
});
