import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { authorizeUrl, fromShopifyOrder, fulfillmentEvent, missedOrder, seal, shopDomain, unseal, usesCnDelivery, validQueryHmac, validWebhookHmac, type ShopifyOrderPayload } from "./shopify";

const order = (over: Partial<ShopifyOrderPayload> = {}): ShopifyOrderPayload => ({
  id: 820982911946154500,
  name: "#1001",
  currency: "MDL",
  financial_status: "pending",
  total_outstanding: "414.95",
  total_weight: 1200,
  note: "Sunați înainte",
  shipping_lines: [{ title: "CN Deliveries", code: null }],
  shipping_address: { first_name: "Ana", last_name: "Rusu", phone: "069123456", address1: "str. Ismail 1", address2: "ap. 5", city: "Chișinău" },
  line_items: [{ name: "Tricou - M", quantity: 2 }, { name: "Card cadou", quantity: 1, requires_shipping: false }],
  ...over,
});

describe("Shopify", () => {
  it("reads only real myshopify addresses", () => {
    expect(shopDomain("https://Magazin-1.myshopify.com/admin")).toBe("magazin-1.myshopify.com");
    expect(shopDomain("magazin.md")).toBeNull();
    expect(shopDomain("evil.com?x=.myshopify.com")).toBeNull();
  });

  it("checks Shopify's signature on install addresses", () => {
    const q = new URLSearchParams({ shop: "a.myshopify.com", code: "c0de", state: "s", timestamp: "1765000000" });
    const msg = "code=c0de&shop=a.myshopify.com&state=s&timestamp=1765000000";
    q.set("hmac", createHmac("sha256", "secret").update(msg).digest("hex"));
    expect(validQueryHmac(q, "secret")).toBe(true);
    expect(validQueryHmac(q, "other")).toBe(false);
    q.set("shop", "b.myshopify.com");
    expect(validQueryHmac(q, "secret")).toBe(false);
  });

  it("checks Shopify's signature on notifications", () => {
    const raw = Buffer.from('{"id":1}');
    const good = createHmac("sha256", "secret").update(raw).digest("base64");
    expect(validWebhookHmac(raw, good, "secret")).toBe(true);
    expect(validWebhookHmac(Buffer.from('{"id":2}'), good, "secret")).toBe(false);
    expect(validWebhookHmac(raw, null, "secret")).toBe(false);
  });

  it("keeps secrets sealed and refuses tampered ones", () => {
    const s = seal("shpat_123");
    expect(s).not.toContain("shpat");
    expect(unseal(s)).toBe("shpat_123");
    expect(unseal(s.slice(0, -2) + "xx")).toBeNull();
    expect(unseal(null)).toBeNull();
  });

  it("asks for an offline token with only the scopes it needs", () => {
    const u = new URL(authorizeUrl("a.myshopify.com", "cid", "https://tms.md/api/shopify/callback", "st"));
    expect(u.host).toBe("a.myshopify.com");
    expect(u.searchParams.get("scope")).toBe("read_orders,write_merchant_managed_fulfillment_orders,write_fulfillments");
    expect(u.searchParams.has("grant_options[]")).toBe(false);
  });

  it("takes only orders delivered by CN Deliveries", () => {
    expect(usesCnDelivery(order())).toBe(true);
    expect(usesCnDelivery(order({ shipping_lines: [{ title: "Livrare CN-Deliveries Chișinău" }] }))).toBe(true);
    expect(usesCnDelivery(order({ shipping_lines: [{ title: "Nova Poshta" }] }))).toBe(false);
    expect(usesCnDelivery(order({ shipping_lines: [] }))).toBe(false);
  });

  it("turns an unpaid order into cash on delivery and a paid one into a prepaid parcel", () => {
    expect(fromShopifyOrder(order(), "2026-12-10")).toMatchObject({
      externalRef: "820982911946154500",
      externalNumber: "#1001",
      order: { recipientName: "Ana Rusu", recipientAddress: "str. Ismail 1, ap. 5", recipientLocality: "Chișinău", codAmount: 41495, weightGrams: 1200, contents: "2 x Tricou - M", notes: "Sunați înainte" },
    });
    expect(fromShopifyOrder(order({ financial_status: "paid", total_outstanding: "0.00" }), "2026-12-10")).toMatchObject({ order: { codAmount: 0 } });
    expect(fromShopifyOrder(order({ financial_status: "authorized" }), "2026-12-10")).toMatchObject({ order: { codAmount: 0 } });
    expect(fromShopifyOrder(order({ currency: "EUR" }), "2026-12-10")).toEqual({ code: "currencyNotMdl", field: "currency" });
    expect(fromShopifyOrder(order({ financial_status: "paid", currency: "EUR" }), "2026-12-10")).toMatchObject({ order: { codAmount: 0 } });
  });

  it("finds the phone wherever Shopify put it, and refuses an order without an address", () => {
    expect(fromShopifyOrder(order({ shipping_address: { name: "Ion", address1: "str. A 1", city: "Bălți" }, phone: "+37369000111" }), "2026-12-10")).toMatchObject({ order: { recipientName: "Ion" } });
    expect(fromShopifyOrder(order({ shipping_address: { name: "Ion", phone: "069000111", city: "Bălți" } }), "2026-12-10")).toEqual({ code: "requiredFields" });
  });

  it("reads an edited order as it is now, not as it was placed", () => {
    const edited = order({
      updated_at: "2026-12-10T09:00:00+02:00",
      line_items: [{ name: "Tricou - M", quantity: 2, current_quantity: 1, grams: 600 }, { name: "Șapcă", quantity: 1, current_quantity: 0, grams: 90 }],
    });
    expect(fromShopifyOrder(edited, "2026-12-10")).toMatchObject({ at: "2026-12-10T07:00:00.000Z", order: { contents: "1 x Tricou - M", weightGrams: 600 } });
    expect(fromShopifyOrder(order({ line_items: [{ name: "Tricou - M", quantity: 2, current_quantity: 2, grams: 600 }] }), "2026-12-10")).toMatchObject({ order: { weightGrams: 1200 } });
  });

  it("takes an order corrected in the shop that never got here, but none from before the shop was connected", () => {
    const connected = new Date("2026-12-09T10:00:00Z");
    const later = { created_at: "2026-12-10T09:00:00+02:00" };
    expect(missedOrder(order(later), connected)).toBe(true);
    expect(missedOrder(order({ created_at: "2026-12-08T09:00:00+02:00" }), connected)).toBe(false);
    expect(missedOrder(order(), connected)).toBe(false);
    expect(missedOrder(order({ ...later, cancelled_at: "2026-12-10T10:00:00+02:00" }), connected)).toBe(false);
    expect(missedOrder(order({ ...later, fulfillment_status: "fulfilled" }), connected)).toBe(false);
    expect(missedOrder(order({ ...later, shipping_lines: [{ title: "Nova Poshta" }] }), connected)).toBe(false);
  });

  it("follows the parcel in Shopify only once the courier has it", () => {
    expect(fulfillmentEvent("NEW")).toBeNull();
    expect(fulfillmentEvent("OUT_FOR_DELIVERY")).toBe("OUT_FOR_DELIVERY");
    expect(fulfillmentEvent("FAILED_ATTEMPT")).toBe("ATTEMPTED_DELIVERY");
    expect(fulfillmentEvent("DELIVERED")).toBe("DELIVERED");
  });
});
