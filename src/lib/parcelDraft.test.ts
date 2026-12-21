import { describe, expect, it } from "vitest";
import { isFilled, readDraft, type ParcelDraft, type ParcelFields } from "./parcelDraft";

const now = new Date("2026-12-21T12:00:00Z").getTime();
const start = (o: Partial<ParcelFields<never>> = {}): ParcelFields<never> => ({
  money: { amount: "250", method: "CASH_RECEIPT", receiptNo: "" },
  proof: { receivedBy: "Ana Rusu", photo: null, signing: false, signature: null },
  failed: { note: "", photo: null },
  hold: { reason: null, note: "", photo: null },
  ...o,
});
const file = { data: new ArrayBuffer(3), name: "photo.jpg", type: "image/jpeg" };
const draft = (o: Partial<ParcelDraft> = {}): ParcelDraft => ({ parcel: "p1", user: "u1", step: "e1", cod: 25_000, key: "k", at: now - 60_000, fields: { ...start(), proof: { receivedBy: "Ion", photo: file, signing: false, signature: null } }, ...o });
const seen = { user: "u1", step: "e1", cod: 25_000, now };

describe("readDraft", () => {
  it("gives back what was filled in, with the key it was sent with", () => {
    expect(readDraft(draft(), seen)).toEqual(draft());
  });

  it("leaves another driver's draft alone", () => {
    expect(readDraft(draft({ user: "u2" }), seen)).toBeNull();
  });

  it("forgets it once the parcel took another step: the photo of a failed attempt is not proof of the next one", () => {
    expect(readDraft(draft({ step: "e0" }), seen)).toBeNull();
  });

  it("forgets it after three days", () => {
    expect(readDraft(draft({ at: now - 4 * 864e5 }), seen)).toBeNull();
    expect(readDraft(draft({ at: now - 2 * 864e5 }), seen)).not.toBeNull();
  });

  it("keeps the photo but asks for the money again when the amount to collect changed", () => {
    const kept = readDraft(draft({ cod: 20_000 }), seen);
    expect(kept?.fields.proof?.photo).toBe(file);
    expect(kept?.fields.money).toBeUndefined();
  });

  it("ignores anything that is not a draft", () => {
    for (const raw of [undefined, null, 42, {}, { user: "u1", step: "e1" }]) expect(readDraft(raw, seen)).toBeNull();
  });
});

describe("isFilled", () => {
  it("is not worth a word while nothing was filled in", () => {
    expect(isFilled(start(), start())).toBe(false);
    // The method is only the one used last.
    expect(isFilled(start({ money: { amount: "250", method: "CARD", receiptNo: "" } }), start())).toBe(false);
    expect(isFilled({}, start())).toBe(false);
  });

  it("counts a photo, a signature, another name, a receipt number, a reason or a note", () => {
    const proof = start().proof;
    expect(isFilled({ proof: { ...proof, photo: file } }, start())).toBe(true);
    expect(isFilled({ proof: { ...proof, signature: "data:image/png;base64,AA" } }, start())).toBe(true);
    expect(isFilled({ proof: { ...proof, receivedBy: "Vecina" } }, start())).toBe(true);
    expect(isFilled({ money: { ...start().money, receiptNo: "17" } }, start())).toBe(true);
    expect(isFilled({ hold: { reason: "DAMAGED", note: "", photo: null } }, start())).toBe(true);
    expect(isFilled({ failed: { note: "Poarta închisă", photo: null } }, start())).toBe(true);
  });
});
