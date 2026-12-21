import { describe, expect, it } from "vitest";
import { nextDraft, readDraft, toDraft } from "./orderDraft";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

describe("order draft", () => {
  it("keeps what was filled in, without empty fields or the form's own", () => {
    expect(toDraft(form({ recipientName: "Ion", recipientPhone: "", type: "PARCEL", pieces: "1", id: "x", next: "new" }))).toEqual({ recipientName: "Ion", type: "PARCEL", pieces: "1" });
  });

  it("keeps nothing when only the starting values are there", () => {
    expect(toDraft(form({ type: "PARCEL", pieces: "1", recipientName: " " }))).toBeNull();
    expect(toDraft(form({ type: "DOCUMENTS", pieces: "1" }))).toEqual({ type: "DOCUMENTS", pieces: "1" });
  });

  it("keeps the date and pickup address for the next order", () => {
    expect(nextDraft(form({ recipientName: "Ion", desiredDate: "2026-12-12", senderAddress: "Str. Mare 1" }))).toEqual({ desiredDate: "2026-12-12", senderAddress: "Str. Mare 1" });
    expect(nextDraft(form({ recipientName: "Ion" }))).toBeNull();
  });

  it("reads a kept order back, without a date that has passed", () => {
    const raw = JSON.stringify({ recipientName: "Ion", desiredDate: "2026-12-10", other: "x", pieces: 3 });
    expect(readDraft(raw, "2026-12-11")).toEqual({ recipientName: "Ion" });
    expect(readDraft(JSON.stringify({ desiredDate: "2026-12-11" }), "2026-12-11")).toEqual({ desiredDate: "2026-12-11" });
    expect(readDraft(JSON.stringify({ desiredDate: "2026-12-01" }), "2026-12-11")).toBeNull();
  });

  it("keeps the one-time key the order was sent with, but only with an order", () => {
    const raw = JSON.stringify({ recipientName: "Ion", sendKey: "k1" });
    expect(readDraft(raw, "2026-12-11")).toEqual({ recipientName: "Ion", sendKey: "k1" });
    expect(readDraft(JSON.stringify({ sendKey: "k1", type: "PARCEL", pieces: "1" }), "2026-12-11")).toBeNull();
    expect(readDraft(JSON.stringify({ recipientName: "Ion", sendKey: 5 }), "2026-12-11")).toEqual({ recipientName: "Ion" });
    expect(nextDraft(form({ senderAddress: "Str. Mare 1", sendKey: "k1" }))).toEqual({ senderAddress: "Str. Mare 1" });
  });

  it("ignores anything that is not a kept order", () => {
    expect(readDraft(null, "2026-12-11")).toBeNull();
    expect(readDraft("{broken", "2026-12-11")).toBeNull();
    expect(readDraft("42", "2026-12-11")).toBeNull();
  });
});
