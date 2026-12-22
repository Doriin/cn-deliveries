import { describe, expect, it } from "vitest";
import { DEFAULT_HEADERS, headersFor } from "@/lib/sheetColumns";
import { buildHeaderIndex, colLetter, parseRow, parseSheetDate, sheetRepeats } from "./map";

const header = ["Nr. comandă", "Destinatar", "Telefon", "Adresa", "Localitate", "Greutate (kg)", "Ramburs (MDL)", "CN Nr. urmărire", "CN Status"];

describe("sheet mapping", () => {
  it("matches headers ignoring case and diacritics", () => {
    const idx = buildHeaderIndex(header.map((h) => h.toUpperCase().replace("ă", "a")), DEFAULT_HEADERS);
    expect(idx.orderRef).toBe(0);
    expect(idx.recipientPhone).toBe(2);
    expect(idx.trackingNo).toBe(7);
    expect(idx.fee).toBeUndefined();
  });
  it("supports per-client header overrides", () => {
    const idx = buildHeaderIndex(["Client", "Tel"], headersFor({ recipientName: "Client", recipientPhone: "Tel" }));
    expect(idx).toMatchObject({ recipientName: 0, recipientPhone: 1 });
  });
  it("parses a valid row", () => {
    const idx = buildHeaderIndex(header, DEFAULT_HEADERS);
    const r = parseRow(["A-17", "Ion Popescu", "069123456", "str. Ștefan cel Mare 1", "Chișinău", "7,5", "350", "", ""], idx, 2);
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.row.rowKey).toBe("ref:A-17");
    expect(r.row.input).toMatchObject({ weightGrams: 7500, codAmount: 35000, pieces: 1, type: "PARCEL", recipientLocality: "Chișinău" });
  });
  it("reports missing required fields and skips empty rows", () => {
    const idx = buildHeaderIndex(header, DEFAULT_HEADERS);
    expect(parseRow(["", "", "", "", "", "", "", "", ""], idx, 3)).toEqual({ kind: "empty" });
    expect(parseRow(["", "Ion", "", "addr", "", "", "", "", ""], idx, 3)).toEqual({ kind: "error", error: "missing_recipientPhone" });
    expect(parseRow(["", "Ion", "069123456", "addr", "", "abc", "", "", ""], idx, 3)).toEqual({ kind: "error", error: "invalid_weight" });
  });
  const idx = buildHeaderIndex(header, headersFor(null));
  it("refuses a phone nobody can call", () => {
    const phone = (p: string, known?: (phone: string) => boolean) => parseRow(["", "Ion", p, "addr", "", "1", "", "", ""], idx, 3, known);
    for (const p of ["nu are", "06912345", "069123456 / 079111222", "069 123 456 (după 17:00)"]) expect(phone(p)).toEqual({ kind: "error", error: "invalid_phone" });
    for (const p of ["069 123 456", "+373 69 123 456", "+40 721 000 000"]) expect(phone(p)).toMatchObject({ kind: "ok" });
  });
  it("leaves alone the phone an order was imported with", () => {
    const row = ["", "Ion", "06912345", "addr", "", "1", "", "", ""];
    expect(parseRow(row, idx, 3, (p) => p === "06912345")).toMatchObject({ kind: "ok", row: { input: { recipientPhone: "06912345" } } });
  });
  it("parses dates and column letters", () => {
    expect(parseSheetDate("17.11.2026")?.toISOString().slice(0, 10)).toBe("2026-11-17");
    expect(parseSheetDate("2026-11-17")?.toISOString().slice(0, 10)).toBe("2026-11-17");
    expect(parseSheetDate("tomorrow")).toBeNull();
    expect([colLetter(0), colLetter(25), colLetter(26), colLetter(27)]).toEqual(["A", "Z", "AA", "AB"]);
  });
  it("refuses days that do not exist", () => {
    expect(parseSheetDate("13.13.2026")).toBeNull();
    expect(parseSheetDate("32.01.2026")).toBeNull();
    expect(parseSheetDate("31.02.2026")).toBeNull();
    expect(parseSheetDate("2026-02-29")).toBeNull();
    expect(parseSheetDate("29.02.2028")?.toISOString().slice(0, 10)).toBe("2028-02-29");
    expect(parseSheetDate("17.11.26")?.toISOString().slice(0, 10)).toBe("2026-11-17");
    expect(parseSheetDate("17.11.226")).toBeNull();
  });
  it("refuses a phone or an absurd amount in the COD column, and too many pieces", () => {
    const idx = buildHeaderIndex([...header, "Colete"], DEFAULT_HEADERS);
    const row = (cod: string, pieces = "") => parseRow(["", "Ion", "069123456", "addr", "", "1", cod, "", "", pieces], idx, 2);
    expect(row("069123456")).toEqual({ kind: "error", error: "cod_is_phone" });
    expect(row("+373 69 123 456")).toEqual({ kind: "error", error: "cod_is_phone" });
    expect(row("69123456")).toEqual({ kind: "error", error: "cod_too_high" });
    expect(row("1.250,50").kind).toBe("ok");
    expect(row("350", "1000")).toEqual({ kind: "error", error: "invalid_pieces" });
  });
  it("finds rows that repeat a tracking number or an order number", () => {
    const idx = buildHeaderIndex(header, DEFAULT_HEADERS);
    const r = (ref: string, tracking: string) => [ref, "Ion", "069123456", "addr", "", "1", "0", tracking, ""];
    const rows = [
      r("A-1", ""), // repeats A-1, which row 4 already has with its tracking number
      r("A-2", "CN-261211-0001"),
      r("A-1", "CN-261211-0002"),
      r("A-2", "CN-261211-0001"), // the same tracking number again
      r("A-3", ""),
      r("A-3", ""), // the same new order twice
      r("", ""),
      r("", ""),
    ];
    expect(sheetRepeats(rows, idx)).toEqual(new Map([[2, "duplicate_order"], [5, "duplicate_tracking"], [7, "duplicate_order"]]));
  });
});
