import { describe, expect, it } from "vitest";
import { parseKg, parseMDL } from "./money";
import { normalizeLocality } from "./text";
import { formatTrackingNo } from "./tracking";

describe("parsing", () => {
  it("parses MDL amounts", () => {
    expect(parseMDL("60")).toBe(6000);
    expect(parseMDL("12,50")).toBe(1250);
    expect(parseMDL("1 200.5 lei")).toBe(120050);
    expect(parseMDL("")).toBe(0);
    expect(parseMDL("abc")).toBeNull();
    expect(parseMDL("1.339")).toBe(133900);
    expect(parseMDL("1.234.567,89")).toBe(123456789);
    expect(parseMDL("1.250,5 MDL")).toBe(125050);
    expect(parseMDL("12.50")).toBe(1250);
    expect(parseMDL("1.2345")).toBeNull();
  });
  it("refuses an amount no payment here can have, before the database does", () => {
    expect(parseMDL("10.000.000")).toBe(1_000_000_000);
    expect(parseMDL("10.000.000,01")).toBeNull();
    expect(parseMDL("99999999")).toBeNull();
    expect(parseMDL("1".repeat(30))).toBeNull();
    // A form with its own, lower limit says so itself.
    expect(parseMDL("99999999", Infinity)).toBe(9_999_999_900);
  });
  it("parses kg", () => {
    expect(parseKg("7,3")).toBe(7300);
    expect(parseKg("2 kg")).toBe(2000);
    expect(parseKg("x")).toBeNull();
  });
  it("normalizes locality names", () => {
    expect(normalizeLocality("mun. Chișinău")).toBe("chisinau");
    expect(normalizeLocality("or. Ialoveni")).toBe("ialoveni");
    expect(normalizeLocality("Stăuceni")).toBe("stauceni");
  });
  it("formats tracking numbers in Moldova time", () => {
    expect(formatTrackingNo(new Date("2026-11-16T23:30:00Z"), 7)).toBe("CN-261117-0007");
  });
});

import { dayBounds, dayPassed, todayMD } from "./dates";
describe("dates", () => {
  it("computes Moldova day bounds", () => {
    const { start, end } = dayBounds("2026-11-16");
    expect(start.toISOString()).toBe("2026-11-15T22:00:00.000Z");
    expect(end.toISOString()).toBe("2026-11-16T22:00:00.000Z");
    expect(dayBounds("2026-07-01").start.toISOString()).toBe("2026-06-30T21:00:00.000Z");
    expect(todayMD(new Date("2026-11-16T23:30:00Z"))).toBe("2026-11-17");
  });
  it("takes a delivery day from today on, or the one the order already had", () => {
    const day = (d: string) => new Date(`${d}T00:00:00Z`);
    expect(dayPassed(day("2026-12-21"), "2026-12-22")).toBe(true);
    expect(dayPassed(day("2026-12-22"), "2026-12-22")).toBe(false);
    expect(dayPassed(null, "2026-12-22")).toBe(false);
    expect(dayPassed(day("2026-12-20"), "2026-12-22", day("2026-12-20"))).toBe(false);
    expect(dayPassed(day("2026-12-20"), "2026-12-22", day("2026-12-21"))).toBe(true);
  });
});

import { normalizePhone } from "./text";
describe("phones", () => {
  it("normalizes Moldovan numbers", () => {
    expect(normalizePhone("069123456")).toBe("+373 69 123 456");
    expect(normalizePhone("+373 69 123 456")).toBe("+373 69 123 456");
    expect(normalizePhone("37369123456")).toBe("+373 69 123 456");
    expect(normalizePhone("022 222 333")).toBe("+373 22 222 333");
    expect(normalizePhone("78111222")).toBe("+373 78 111 222");
    expect(normalizePhone("+40 721 000 000")).toBe("+40 721 000 000");
  });
});
