import { describe, expect, it, vi } from "vitest";
import { createOutbox, type Answer } from "./outbox";
import type { UnsentStep } from "./unsent";

let n = 0;
const step = (parcel: string, over: Partial<UnsentStep> = {}): UnsentStep => ({
  key: `k${++n}`, user: "andrei", parcel, to: "DELIVERED", seen: "OUT_FOR_DELIVERY", label: `str. ${parcel}`, madeAt: n, fields: { receivedBy: "Ana" }, cash: 0,
  photo: { data: new ArrayBuffer(1), name: "p.jpg", type: "image/jpeg" }, tried: false, state: "unsent", answeredAt: null, ...over,
});
const ok: Answer = { ok: true, held: false, at: 500 };
const later = () => new Promise((r) => setTimeout(r, 0));

/** A phone: what it keeps, whether it has signal, and what the server answers. */
async function phone(o: { kept?: UnsentStep[]; signal?: boolean; storage?: boolean; answer?: (s: UnsentStep, late: boolean) => Answer | Promise<Answer> } = {}) {
  const disk = new Map((o.kept ?? []).map((s) => [s.key, s]));
  const world = { signal: o.signal ?? true, answer: o.answer ?? (() => ok) };
  const sent: { parcel: string; to: string; late: boolean; triedOnDisk?: boolean }[] = [];
  const outbox = createOutbox({
    disk: {
      all: async () => [...disk.values()],
      put: async (s) => (o.storage === false ? false : !!disk.set(s.key, s)),
      drop: async (key) => void disk.delete(key),
    },
    post: async (s, late) => {
      sent.push({ parcel: s.parcel, to: s.to, late, triedOnDisk: disk.get(s.key)?.tried });
      return world.signal ? world.answer(s, late) : "none";
    },
    online: () => world.signal,
    reachable: async () => world.signal,
    now: () => 1000,
    patience: 30,
  });
  const answered = vi.fn();
  outbox.onAnswered(answered);
  await outbox.open("andrei");
  const unsent = () => outbox.state().steps.filter((s) => s.state === "unsent").map((s) => s.parcel);
  return { disk, world, sent, outbox, answered, unsent };
}

describe("a step with signal", () => {
  it("is sent at once and is never shown as unsent", async () => {
    const seen: number[] = [];
    const p = await phone();
    p.outbox.subscribe(() => seen.push(p.unsent().length));
    const s = step("a");
    expect(await p.outbox.submit(s)).toEqual({ kind: "saved" });
    expect(p.sent).toEqual([{ parcel: "a", to: "DELIVERED", late: false, triedOnDisk: true }]);
    expect(Math.max(0, ...seen)).toBe(0);
    // Its photo is not needed any more.
    expect(p.disk.get(s.key)).toMatchObject({ state: "sent", answeredAt: 500, photo: null });
  });

  it("that the server refuses is not kept: the driver looks again", async () => {
    const p = await phone({ answer: () => ({ error: "codChanged" }) });
    expect(await p.outbox.submit(step("a"))).toEqual({ kind: "refused", error: "codChanged" });
    expect(p.disk.size).toBe(0);
    expect(p.unsent()).toEqual([]);
  });

  it("whose answer takes too long is kept, and still counts once the answer comes", async () => {
    let answer: (a: Answer) => void = () => {};
    const p = await phone({ answer: () => new Promise<Answer>((r) => (answer = r)) });
    expect(await p.outbox.submit(step("a"))).toEqual({ kind: "kept" });
    expect(p.unsent()).toEqual(["a"]);
    // "Send now" meanwhile does not send it a second time.
    await p.outbox.flush();
    expect(p.sent).toHaveLength(1);
    answer(ok);
    await later();
    expect(p.unsent()).toEqual([]);
    expect(p.answered).toHaveBeenCalledTimes(1);
  });

  it("refused after the driver has left is sent again as a late one, for the office", async () => {
    let refuse: (a: Answer) => void = () => {};
    const p = await phone({ answer: (_, late) => (late ? { ok: true, held: true, at: 900 } : new Promise<Answer>((r) => (refuse = r))) });
    await p.outbox.submit(step("a"));
    refuse({ error: "codChanged" });
    await vi.waitFor(() => expect(p.sent.map((s) => s.late)).toEqual([false, true]));
    await vi.waitFor(() => expect(p.outbox.state().steps[0]).toMatchObject({ state: "held", answeredAt: 900 }));
  });
});

describe("a step without signal", () => {
  it("is kept without trying, can be taken back, and is sent when the signal is back", async () => {
    const p = await phone({ signal: false });
    const [a, b] = [step("a"), step("b")];
    expect(await p.outbox.submit(a)).toEqual({ kind: "kept" });
    expect(await p.outbox.submit(b)).toEqual({ kind: "kept" });
    expect(p.sent).toEqual([]);
    expect(p.unsent()).toEqual(["a", "b"]);
    expect(p.outbox.cancellable(a.key)).toBe(true);
    expect(p.outbox.cancel(a.key)).toBe(true);
    p.world.signal = true;
    expect(await p.outbox.flush()).toBe(true);
    expect(p.sent.map((s) => [s.parcel, s.late])).toEqual([["b", true]]);
    expect(p.unsent()).toEqual([]);
  });

  it("says when there is still no signal, and changes nothing", async () => {
    const p = await phone({ signal: false, kept: [step("a")] });
    expect(await p.outbox.flush()).toBe(false);
    expect(p.sent).toEqual([]);
    expect(p.unsent()).toEqual(["a"]);
  });

  it("survives the app being closed: what the phone kept is sent as late", async () => {
    const a = step("a", { tried: true });
    const p = await phone({ kept: [a] });
    // It may have reached the office already.
    expect(p.outbox.cancellable(a.key)).toBe(false);
    await p.outbox.flush();
    expect(p.sent).toMatchObject([{ parcel: "a", late: true }]);
  });

  it("waits for the parcel's earlier step, and goes after it", async () => {
    const p = await phone({ signal: false });
    await p.outbox.submit(step("a", { to: "FAILED_ATTEMPT" }));
    p.world.signal = true;
    expect(await p.outbox.submit(step("a", { seen: "FAILED_ATTEMPT" }))).toEqual({ kind: "kept" });
    await p.outbox.flush();
    expect(p.sent.map((s) => s.to)).toEqual(["FAILED_ATTEMPT", "DELIVERED"]);
  });
});

describe("sending what was kept", () => {
  it("goes on past a parcel the server cannot take now", async () => {
    const p = await phone({ kept: [step("a", { to: "FAILED_ATTEMPT" }), step("a"), step("b")], answer: (s) => (s.parcel === "a" ? "busy" : ok) });
    expect(await p.outbox.flush()).toBe(false);
    expect(p.sent.map((s) => s.parcel)).toEqual(["a", "b"]);
    expect(p.unsent()).toEqual(["a", "a"]);
  });

  it("stops when the driver is signed out, and keeps everything", async () => {
    const p = await phone({ kept: [step("a"), step("b")], answer: () => "signedOut" });
    expect(await p.outbox.flush()).toBe(false);
    expect(p.sent).toHaveLength(1);
    expect(p.unsent()).toEqual(["a", "b"]);
    expect(p.outbox.state().signedOut).toBe(true);
  });

  it("drops one that can never be recorded, and says so", async () => {
    const p = await phone({ kept: [step("a")], answer: () => ({ error: "notFound" }) });
    await p.outbox.flush();
    expect(p.unsent()).toEqual([]);
    expect(p.answered).toHaveBeenCalledWith(expect.objectContaining({ parcel: "a" }), "notFound");
  });

  it("leaves another driver's steps on the phone, unseen", async () => {
    const p = await phone({ kept: [step("a", { user: "sergiu" })] });
    await p.outbox.flush();
    expect(p.sent).toEqual([]);
    expect(p.unsent()).toEqual([]);
    expect(p.disk.size).toBe(1);
  });
});

describe("a phone that cannot keep anything", () => {
  it("sends the step as before", async () => {
    const p = await phone({ storage: false });
    expect(await p.outbox.submit(step("a"))).toEqual({ kind: "saved" });
    p.world.signal = false;
    expect(await p.outbox.submit(step("b"))).toEqual({ kind: "refused", error: "saveFailed" });
    expect(p.unsent()).toEqual([]);
  });
});
