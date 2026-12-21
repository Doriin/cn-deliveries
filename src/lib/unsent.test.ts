import { describe, expect, it } from "vitest";
import { canCancel, cashNow, dayNow, expired, lastStep, nextToSend, stepsSince, type UnsentStep } from "./unsent";

const RENDERED = 1_000_000;
let n = 0;
const step = (parcel: string, over: Partial<UnsentStep> = {}): UnsentStep => ({
  key: `k${++n}`, user: "andrei", parcel, to: "DELIVERED", seen: "OUT_FOR_DELIVERY", label: `str. ${parcel}`, madeAt: n, fields: {}, cash: 0, photo: null, tried: false, state: "unsent", answeredAt: null, ...over,
});

describe("steps a screen does not know about yet", () => {
  it("are the unsent ones, and the ones the server answered after the screen was made", () => {
    const unsent = step("a");
    const before = step("b", { state: "sent", answeredAt: RENDERED - 1 });
    const after = step("c", { state: "sent", answeredAt: RENDERED + 1 });
    expect(stepsSince([after, before, unsent], RENDERED)).toEqual([unsent, after]);
  });

  it("the latest one counts for a parcel", () => {
    const first = step("a", { to: "FAILED_ATTEMPT" });
    const second = step("a", { seen: "FAILED_ATTEMPT" });
    expect(lastStep([second, first], "a", RENDERED)).toBe(second);
    expect(lastStep([second, first], "b", RENDERED)).toBeNull();
  });
});

describe("sending", () => {
  it("goes in the order the steps were made, past parcels the server could not take now", () => {
    const [a1, a2, b, c] = [step("a", { to: "FAILED_ATTEMPT" }), step("a"), step("b"), step("c", { state: "sent", answeredAt: 5 })];
    const all = [c, b, a2, a1];
    expect(nextToSend(all, "andrei", new Set())).toBe(a1);
    expect(nextToSend(all, "andrei", new Set(["a"]))).toBe(b);
    expect(nextToSend(all, "andrei", new Set(["a", "b"]))).toBeNull();
  });

  it("leaves another driver's steps for them", () => {
    expect(nextToSend([step("a")], "sergiu", new Set())).toBeNull();
  });
});

describe("taking a step back", () => {
  it("works only while it surely never left the phone, and for the parcel's last one", () => {
    const first = step("a", { to: "FAILED_ATTEMPT" });
    const second = step("a");
    expect(canCancel([first, second], second)).toBe(true);
    expect(canCancel([first, second], first)).toBe(false);
    expect(canCancel([first], { ...first, tried: true })).toBe(false);
    expect(canCancel([first], { ...first, state: "sent" })).toBe(false);
  });
});

it("forgets answered steps after a day, unsent ones never", () => {
  const old = step("a", { state: "sent", answeredAt: 1, madeAt: 1 });
  const waiting = step("b", { madeAt: 1 });
  expect(expired([old, waiting], 1 + 25 * 3_600_000)).toEqual([old.key]);
  expect(expired([old, waiting], 1 + 23 * 3_600_000)).toEqual([]);
});

describe("the day's list", () => {
  const row = (id: string, cod = 0) => ({ id, address: `str. ${id}`, cod });
  const day = { deliver: [{ locality: "Bălți", stops: [row("a", 100), row("b", 200)] }, { locality: "Orhei", stops: [row("c", 300)] }], retry: [row("d", 400)], delivered: [{ id: "z", address: "str. z" }], checking: [] };

  it("is as the server made it when nothing happened since", () => {
    expect(dayNow(day, [], RENDERED)).toMatchObject({ deliver: day.deliver, retry: [{ id: "d", step: null }], unsent: [], delivered: day.delivered, left: 4, done: 1, cod: 1000 });
  });

  it("counts a delivery not sent yet as done, and drops the place left empty", () => {
    const s = step("c", { cash: 300 });
    const now = dayNow(day, [s], RENDERED);
    expect(now.deliver.map((g) => g.locality)).toEqual(["Bălți"]);
    expect(now).toMatchObject({ unsent: [s], left: 3, done: 2, cod: 700 });
  });

  it("puts a failed attempt under the ones to try again, still marked", () => {
    const s = step("a", { to: "FAILED_ATTEMPT" });
    const now = dayNow(day, [s], RENDERED);
    expect(now.deliver[0]!.stops.map((r) => r.id)).toEqual(["b"]);
    expect(now.retry.map((r) => [r.id, r.step])).toEqual([["a", s], ["d", null]]);
    expect(now).toMatchObject({ unsent: [], left: 4, done: 1, cod: 1000 });
  });

  it("moves a delivery that has just arrived to the delivered ones", () => {
    const now = dayNow(day, [step("a", { state: "sent", answeredAt: RENDERED + 1 })], RENDERED);
    expect(now.delivered.map((d) => d.id)).toEqual(["a", "z"]);
    expect(now).toMatchObject({ unsent: [], left: 3, done: 2 });
  });

  it("shows one the office has to look at apart, once", () => {
    const s = step("b", { state: "held", answeredAt: RENDERED + 1 });
    expect(dayNow(day, [s], RENDERED)).toMatchObject({ checking: [{ id: "b", to: "DELIVERED" }], left: 3, done: 1 });
    const known = { ...day, checking: [{ id: "b", address: "str. b", to: "DELIVERED" as const, madeAt: 1, cash: 0 }] };
    expect(dayNow(known, [s], RENDERED).checking).toHaveLength(1);
  });

  it("does not list a parcel to deliver while the office looks at what was done to it", () => {
    const now = dayNow({ ...day, checking: [{ id: "b", address: "str. b", to: "DELIVERED" as const, madeAt: 1, cash: 0 }, { id: "d", address: "str. d", to: "REFUSED" as const, madeAt: 2, cash: 0 }] }, [], RENDERED);
    expect(now.deliver.flatMap((g) => g.stops.map((r) => r.id))).toEqual(["a", "c"]);
    expect(now.retry).toEqual([]);
    expect(now).toMatchObject({ left: 2, cod: 400 });
  });

  it("still lists an unsent step of a parcel that is no longer on the list", () => {
    const s = step("gone", { to: "FAILED_ATTEMPT" });
    expect(dayNow(day, [s], RENDERED).unsent).toEqual([s]);
  });
});

describe("the cash on the driver", () => {
  const known = { cashHeld: 1000, checking: [{ id: "x", address: "str. x", to: "DELIVERED" as const, madeAt: 1, cash: 70 }] };

  it("includes what the office does not have on paper yet", () => {
    const steps = [step("a", { cash: 200 }), step("b", { cash: 30, state: "held", answeredAt: RENDERED + 1 }), step("c", { cash: 5, state: "sent", answeredAt: RENDERED + 1 })];
    expect(cashNow(known, steps, RENDERED)).toEqual({ total: 1305, unsent: 200, checking: 100 });
  });

  it("counts a step once the server's own numbers have it only there", () => {
    const steps = [step("x", { cash: 70, state: "held", answeredAt: RENDERED - 1 }), step("c", { cash: 5, state: "sent", answeredAt: RENDERED - 1 })];
    expect(cashNow(known, steps, RENDERED)).toEqual({ total: 1070, unsent: 0, checking: 70 });
  });
});
