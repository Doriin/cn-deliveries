import { describe, expect, it } from "vitest";
import { calendarDate } from "./dates";
import { MAX_RECIPIENT_CHANGES, RECIPIENT_NOTE_MAX, planRecipientChange, recipientDays, recipientMay, type RecipientOrder } from "./recipientChange";

/** A Tuesday. */
const today = "2026-12-22";
const order = (o: Partial<RecipientOrder> = {}): RecipientOrder => ({
  status: "AT_WAREHOUSE", pickedUp: true, desiredDate: null, recipientAddress: "Str. Test 1", recipientLocality: "Chișinău", recipientNote: null, changes: 0, ...o,
});
const nothing = { day: null, address: null, note: null };

describe("what a recipient may change", () => {
  it("everything until the driver sets out, and again after a failed delivery", () => {
    for (const s of ["NEW", "CONFIRMED", "PICKED_UP", "AT_WAREHOUSE", "POSTPONED", "FAILED_ATTEMPT"] as const) expect(recipientMay(s)).toBe("all");
  });
  it("only a message while the driver is on the way", () => expect(recipientMay("OUT_FOR_DELIVERY")).toBe("note"));
  it("nothing on a blocked parcel, one going back or a closed one", () => {
    for (const s of ["ON_HOLD", "REFUSED", "RETURNING", "RETURNED", "DELIVERED", "CANCELLED", "LOST"] as const) expect(recipientMay(s)).toBeNull();
  });
});

describe("the days a recipient can choose", () => {
  it("are the next ten working days, from tomorrow", () => {
    expect(recipientDays(order(), today)).toEqual([
      "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-04", "2027-01-05",
    ]);
  });
  it("do not come before the day the sender chose while the parcel is still with them", () => {
    const planned = { desiredDate: calendarDate("2026-12-29") };
    expect(recipientDays(order({ ...planned, status: "CONFIRMED", pickedUp: false }), today)[0]).toBe("2026-12-30");
    expect(recipientDays(order({ ...planned }), today)[0]).toBe("2026-12-23");
  });
  it("leave out the day already planned", () => {
    expect(recipientDays(order({ desiredDate: calendarDate("2026-12-24") }), today)).not.toContain("2026-12-24");
  });
  it("are none when the day cannot change", () => expect(recipientDays(order({ status: "OUT_FOR_DELIVERY" }), today)).toEqual([]));
});

describe("planRecipientChange", () => {
  it("takes another day, address and a message together", () => {
    expect(planRecipientChange(order(), { day: "2026-12-24", address: " Str. Nouă 5,  ap. 3 ", note: " Sunați înainte " }, today)).toEqual({
      changed: { desiredDate: calendarDate("2026-12-24"), recipientAddress: "Str. Nouă 5, ap. 3", recipientNote: "Sunați înainte" }, postpone: false,
    });
  });
  it("postpones a failed delivery when a day is chosen, and leaves it to be tried again when it is not", () => {
    const failed = order({ status: "FAILED_ATTEMPT" });
    expect(planRecipientChange(failed, { ...nothing, day: "2026-12-23" }, today)).toMatchObject({ postpone: true });
    expect(planRecipientChange(failed, { ...nothing, note: "Interfon 24" }, today)).toMatchObject({ postpone: false });
  });
  it("refuses a day that was not offered", () => {
    for (const day of ["2026-12-22", "2026-12-26", "2027-03-01", "mâine"]) expect(planRecipientChange(order(), { ...nothing, day }, today)).toEqual({ error: "invalidDate" });
  });
  it("refuses a day or an address once the driver set out, but takes a message", () => {
    const out = order({ status: "OUT_FOR_DELIVERY" });
    expect(planRecipientChange(out, { ...nothing, day: "2026-12-23" }, today)).toEqual({ error: "recipientOnTheWay" });
    expect(planRecipientChange(out, { ...nothing, address: "Str. Nouă 5" }, today)).toEqual({ error: "recipientOnTheWay" });
    expect(planRecipientChange(out, { ...nothing, note: "Interfon 24" }, today)).toEqual({ changed: { recipientNote: "Interfon 24" }, postpone: false });
  });
  it("refuses everything on a closed parcel", () => expect(planRecipientChange(order({ status: "DELIVERED" }), { ...nothing, note: "Salut" }, today)).toEqual({ error: "recipientTooLate" }));
  it("refuses an address when we do not know the locality: the price depends on it", () => {
    expect(planRecipientChange(order({ recipientLocality: null }), { ...nothing, address: "Str. Nouă 5" }, today)).toEqual({ error: "recipientTooLate" });
  });
  it("wants something to change", () => {
    expect(planRecipientChange(order(), nothing, today)).toEqual({ error: "recipientNothing" });
    expect(planRecipientChange(order(), { ...nothing, address: "  ", note: "" }, today)).toEqual({ error: "recipientNothing" });
  });
  it("answers the same form sent twice with nothing left to do", () => {
    const after = order({ status: "POSTPONED", desiredDate: calendarDate("2026-12-23"), recipientAddress: "Str. Nouă 5", recipientNote: "Interfon 24" });
    expect(planRecipientChange(after, { day: "2026-12-23", address: "Str. Nouă 5", note: "Interfon 24" }, today)).toEqual({ changed: {}, postpone: false });
  });
  it("refuses texts that are too short or too long", () => {
    expect(planRecipientChange(order(), { ...nothing, address: "5" }, today)).toEqual({ error: "addressTooShort" });
    expect(planRecipientChange(order(), { ...nothing, address: "x".repeat(501) }, today)).toEqual({ error: "textTooLong" });
    expect(planRecipientChange(order(), { ...nothing, note: "x".repeat(RECIPIENT_NOTE_MAX + 1) }, today)).toEqual({ error: "textTooLong" });
  });
  it("stops after a few changes: then it takes a call", () => {
    expect(planRecipientChange(order({ changes: MAX_RECIPIENT_CHANGES }), { ...nothing, day: "2026-12-23" }, today)).toEqual({ error: "recipientTooMany" });
  });
});
