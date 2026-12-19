import { describe, expect, it } from "vitest";
import { foldRo, searchWords } from "./shipmentFilters";

describe("search", () => {
  it("ignores case and Romanian diacritics, both forms of ș and ț", () => {
    expect(foldRo("Ștefan cel Mare")).toBe("stefan cel mare");
    expect(foldRo("Şoldăneşti")).toBe("soldanesti");
    expect(foldRo("ȚARĂ Bălți Râșcani Înger")).toBe("tara balti rascani inger");
  });
  it("needs every word, each matching somewhere", () => {
    expect(searchWords("  Ion   Botanica ").map((w) => w.text)).toEqual(["ion", "botanica"]);
    expect(searchWords("")).toEqual([]);
  });
  it("reads phones by digits, also the last digits and numbers typed with 0 or in groups", () => {
    expect(searchWords("069 123 456")).toEqual([{ text: "069123456", compact: "069123456", digits: "69123456" }]);
    expect(searchWords("+373 69 123 456")[0]!.digits).toBe("37369123456");
    expect(searchWords("3456")[0]!.digits).toBe("3456");
    expect(searchWords("12")[0]!.digits).toBeNull();
    expect(searchWords("Ismail 12 3").map((w) => w.text)).toEqual(["ismail", "12", "3"]);
  });
  it("finds a tracking number typed with spaces or without dashes", () => {
    expect(searchWords("CN 261211 0001").map((w) => w.compact)).toEqual(["CN", "2612110001"]);
    expect(searchWords("cn2612110001")[0]!.compact).toBe("CN2612110001");
    expect(searchWords("CN-261211-0001")[0]!.compact).toBe("CN2612110001");
  });
});
