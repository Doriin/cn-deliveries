import { describe, expect, it } from "vitest";
import { savedQuery } from "./listMemory";

describe("remembered shipments list", () => {
  it("is empty when nothing was saved", () => {
    expect(savedQuery(undefined)).toBe("");
    expect(savedQuery("")).toBe("");
  });

  it("keeps the tab and filters in a fixed order", () => {
    expect(savedQuery("page=2&q=Ion&status=ALL&courier=c1")).toBe("status=ALL&q=Ion&courier=c1&page=2");
  });

  it("drops unknown and empty values", () => {
    expect(savedQuery("status=PROBLEMS&created=CN-1&q=&next=%2Fx")).toBe("status=PROBLEMS");
  });
});
