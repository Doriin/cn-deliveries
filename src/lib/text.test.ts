import { describe, expect, it } from "vitest";
import { normalizeIban, normalizePhone } from "./text";
import { looksLikePhone } from "./portal";

describe("phones", () => {
  it("writes whole Moldovan numbers one way", () => {
    expect(normalizePhone("069123456")).toBe("+373 69 123 456");
    expect(normalizePhone("69123456")).toBe("+373 69 123 456");
    expect(normalizePhone("+373 069 123 456")).toBe("+373 69 123 456");
    expect(normalizePhone("00 373 69 123 456")).toBe("00 373 69 123 456");
  });
  it("keeps a number with a digit missing as typed", () => {
    expect(normalizePhone("06912345")).toBe("06912345");
    expect(normalizePhone("+373 06912345")).toBe("+373 06912345");
  });
  it("accepts whole Moldovan numbers and foreign numbers with +", () => {
    expect(looksLikePhone("069123456")).toBe(true);
    expect(looksLikePhone("+373 22 000 000")).toBe(true);
    expect(looksLikePhone("+40 721 000 000")).toBe(true);
    expect(looksLikePhone("+1 (555) 123-4567")).toBe(true);
  });
  it("refuses incomplete numbers and foreign numbers without +", () => {
    expect(looksLikePhone("06912345")).toBe(false);
    expect(looksLikePhone("6912345")).toBe(false);
    expect(looksLikePhone("+373 69 123 45")).toBe(false);
    expect(looksLikePhone("40721000000")).toBe(false);
    expect(looksLikePhone("123456")).toBe(false);
    expect(looksLikePhone("+40 72")).toBe(false);
  });
});

describe("IBAN", () => {
  it("accepts a Moldovan IBAN, with or without spaces", () => {
    expect(normalizeIban("MD24 AG00 0225 1000 1310 4168")).toBe("MD24AG000225100013104168");
    expect(normalizeIban("md24ag000225100013104168")).toBe("MD24AG000225100013104168");
  });
  it("refuses wrong check digits, length or country", () => {
    expect(normalizeIban("MD25AG000225100013104168")).toBeNull();
    expect(normalizeIban("MD24AG00022510001310416")).toBeNull();
    expect(normalizeIban("RO49AAAA1B31007593840000")).toBeNull();
  });
});
