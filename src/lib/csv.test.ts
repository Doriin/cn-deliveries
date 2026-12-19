import { describe, expect, it } from "vitest";
import { csvCell } from "./csv";

describe("csvCell", () => {
  it("keeps formulas from running", () => {
    expect(csvCell('=HYPERLINK("http://x.md","Click")')).toBe(`"'=HYPERLINK(""http://x.md"",""Click"")"`);
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("\t=1+1")).toBe("'\t=1+1");
  });

  it("leaves numbers, phones and plain text readable", () => {
    expect(csvCell("-12,50")).toBe("-12,50");
    expect(csvCell("850,00")).toBe("850,00");
    expect(csvCell(3)).toBe("3");
    expect(csvCell("+373 69 123 456")).toBe(`"=""+373 69 123 456"""`);
    expect(csvCell("str. Ismail 1; ap. 2")).toBe(`"str. Ismail 1; ap. 2"`);
    expect(csvCell(null)).toBe("");
    expect(csvCell("Ana Popescu")).toBe("Ana Popescu");
  });
});
