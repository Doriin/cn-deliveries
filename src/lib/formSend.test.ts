import { describe, expect, it } from "vitest";
import { readSend } from "./formSend";
import { newSendKey } from "./sendKey";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};
const sendKey = newSendKey();
const hash = (fields: Record<string, string>) => readSend(form({ sendKey, ...fields }), "u1", ["amount", "note"])!.hash;

describe("readSend", () => {
  it("takes the key a form was sent with", () => {
    expect(readSend(form({ sendKey, amount: "100" }), "u1", ["amount"])).toMatchObject({ userId: "u1", key: sendKey });
  });

  it("does without a key, or with one that is not ours", () => {
    expect(readSend(form({ amount: "100" }), "u1", ["amount"])).toBeNull();
    expect(readSend(form({ sendKey: "x".repeat(500), amount: "100" }), "u1", ["amount"])).toBeNull();
  });

  it("knows the same content again, whatever else the form carries", () => {
    expect(hash({ amount: "100", expected: "300" })).toBe(hash({ amount: " 100 ", expected: "200" }));
  });

  it("tells other content apart, also when it moved to another field", () => {
    expect(hash({ amount: "100" })).not.toBe(hash({ amount: "120" }));
    expect(hash({ amount: "100" })).not.toBe(hash({ note: "100" }));
  });
});

describe("newSendKey", () => {
  it("is different every time", () => {
    expect(newSendKey()).toMatch(/^[0-9a-f]{32}$/);
    expect(newSendKey()).not.toBe(newSendKey());
  });
});
