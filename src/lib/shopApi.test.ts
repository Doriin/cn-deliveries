import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isPrivateIp } from "./safePost";
import { apiShipment, bearerKey, cleanUrl, hashKey, newApiKey, parseShopOrder, pushDelay, shopKey, signPush } from "./shopApi";

const order = (over: Record<string, unknown> = {}) => ({
  externalRef: "1234",
  externalNumber: "#1234",
  recipient: { name: "Ana Rusu", phone: "069 123 456", locality: "Chișinău", address: "str. Ismail 1, ap. 5" },
  parcel: { weightKg: 1.5, pieces: 1, contents: "2 x Tricou" },
  codAmount: 850.5,
  currency: "MDL",
  ...over,
});

describe("shop orders", () => {
  it("turns a shop's order into a client order, in bani and grams", () => {
    const r = parseShopOrder(order(), "2026-12-10");
    expect(r).toMatchObject({
      externalRef: "1234",
      externalNumber: "#1234",
      order: { recipientName: "Ana Rusu", recipientLocality: "Chișinău", weightGrams: 1500, codAmount: 85050, pieces: 1, type: "PARCEL", contents: "2 x Tricou", senderAddress: null },
    });
  });

  it("accepts amounts and ids written as text", () => {
    const r = parseShopOrder(order({ externalRef: 77, codAmount: "120,40", parcel: { weightKg: "0.25" } }), "2026-12-10");
    expect(r).toMatchObject({ externalRef: "77", order: { codAmount: 12040, weightGrams: 250, pieces: 1 } });
  });

  it("says which field is missing or wrong", () => {
    expect(parseShopOrder(order({ recipient: { name: "Ana", phone: "069123456", locality: "Bălți" } }), "2026-12-10")).toEqual({ code: "requiredFields", field: "recipient.address" });
    expect(parseShopOrder(order({ externalRef: "" }), "2026-12-10")).toEqual({ code: "requiredFields", field: "externalRef" });
    expect(parseShopOrder(order({ codAmount: -1 }), "2026-12-10")).toEqual({ code: "invalidAmount", field: "codAmount" });
    expect(parseShopOrder(order({ parcel: { weightKg: "heavy" } }), "2026-12-10")).toEqual({ code: "invalidWeight", field: "parcel.weightKg" });
    expect(parseShopOrder(order({ codAmount: 5_000_000 }), "2026-12-10")).toEqual({ code: "codTooHigh", field: "codAmount" });
    expect(parseShopOrder(order({ parcel: { weightKg: 5000 } }), "2026-12-10")).toEqual({ code: "weightTooHigh", field: "parcel.weightKg" });
    expect(parseShopOrder(order({ parcel: { pieces: 0 } }), "2026-12-10")).toEqual({ code: "invalidPieces", field: "parcel.pieces" });
    expect(parseShopOrder(order({ desiredDate: "2026-12-01" }), "2026-12-10")).toEqual({ code: "invalidDate", field: "desiredDate" });
    expect(parseShopOrder(order({ recipient: { ...order().recipient, phone: "abc" } }), "2026-12-10")).toEqual({ code: "invalidPhone", field: "recipient.phone" });
    expect(parseShopOrder(order({ notes: "x".repeat(501) }), "2026-12-10")).toEqual({ code: "textTooLong", field: "notes" });
    // Sent again later: the day the order already had may have passed.
    expect(parseShopOrder(order({ desiredDate: "2026-12-01" }), "2026-12-10", new Date("2026-12-01T00:00:00Z"))).toMatchObject({ externalRef: "1234" });
    expect(parseShopOrder("nope", "2026-12-10")).toEqual({ code: "invalidJson" });
  });

  it("collects cash on delivery only in lei, but takes prepaid orders in any currency", () => {
    expect(parseShopOrder(order({ currency: "EUR" }), "2026-12-10")).toEqual({ code: "currencyNotMdl", field: "currency" });
    expect(parseShopOrder(order({ currency: "EUR", codAmount: 0 }), "2026-12-10")).toMatchObject({ order: { codAmount: 0 } });
  });
});

describe("API keys and signatures", () => {
  it("makes keys that only the hash identifies", () => {
    const { key, hash, hint } = newApiKey();
    expect(key).toMatch(/^cnd_[0-9a-f]{40}$/);
    expect(hash).toBe(hashKey(key));
    expect(key.startsWith(hint)).toBe(true);
    expect(bearerKey(`Bearer ${key}`)).toBe(key);
    expect(bearerKey(`Bearer ${key.toUpperCase().replace("CND_", "cnd_")}`)).toBe(key);
    expect(bearerKey("Bearer nope")).toBeNull();
    expect(bearerKey(null)).toBeNull();
  });

  it("signs the timestamp and the body the way the plugins check it", () => {
    const body = '{"event":"shipment.updated"}';
    const expected = createHmac("sha256", "whsec_x").update(`1765000000.${body}`).digest("hex");
    expect(signPush("whsec_x", 1765000000, body)).toBe(`sha256=${expected}`);
  });

  it("retries a shop for about a day, then gives up", () => {
    const waits = [1, 2, 3, 4, 5, 6, 7].map(pushDelay);
    expect(waits.every((w) => w !== null)).toBe(true);
    expect(waits.reduce((a, w) => a! + w!, 0)).toBeGreaterThan(20 * 60);
    expect(pushDelay(8)).toBeNull();
  });

  it("keeps only plain web addresses and refuses this server's own network", () => {
    expect(cleanUrl("https://shop.md/wp-json/cn-deliveries/v1/status")).toBe("https://shop.md/wp-json/cn-deliveries/v1/status");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("ftp://shop.md")).toBeNull();
    expect(["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1"].every(isPrivateIp)).toBe(true);
    expect(["198.18.0.1", "198.19.255.1", "192.0.0.8", "64:ff9b::7f00:1", "2002:7f00:1::1", "2001:0:4136::1", "::ffff:7f00:1", "::"].every(isPrivateIp)).toBe(true);
    expect(["8.8.8.8", "185.10.10.10", "198.20.0.1", "2a00:1450::1", "::ffff:8.8.8.8"].some(isPrivateIp)).toBe(false);
  });

  it("tells one shop from another, whatever the scheme or www", () => {
    expect(shopKey("https://www.Shop.md/")).toBe(shopKey("http://shop.md"));
    expect(shopKey("https://shop.md")).not.toBe(shopKey("https://staging.shop.md"));
    expect(shopKey("https://site.md/magazin/")).toBe("site.md/magazin");
    expect(shopKey(null)).toBeNull();
  });
});

describe("what the shop sees", () => {
  const row = {
    id: "s1", trackingNo: "CN-261210-0001", trackKey: "0123456789abcdef", externalRef: "1234", status: "FAILED_ATTEMPT" as const, statusReason: "NO_ANSWER", codAmount: 85050,
    deliveryFee: 6000, zoneId: null, feeOverridden: false, deliveredAt: null, updatedAt: new Date("2026-12-10T10:00:00Z"), receivedBy: "Ana",
  };

  it("gives the status and reason in three languages, lei as numbers and the tracking page", () => {
    const s = apiShipment(row, "https://tms.cn-deliveries.com");
    expect(s).toMatchObject({
      trackingUrl: "https://tms.cn-deliveries.com/track/CN-261210-0001?k=0123456789abcdef",
      statusLabel: { ro: "Livrare eșuată", en: expect.any(String), ru: expect.any(String) },
      reasonLabel: { ro: "Nu răspunde" },
      codAmount: 850.5,
      deliveryFee: null,
      receivedBy: null,
      updatedAt: "2026-12-10T10:00:00.000Z",
    });
    expect(apiShipment({ ...row, zoneId: "z", status: "DELIVERED", statusReason: null }, "x")).toMatchObject({ deliveryFee: 60, receivedBy: "Ana", reasonLabel: null });
  });
});
