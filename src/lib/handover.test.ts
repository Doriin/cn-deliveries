import { describe, expect, it } from "vitest";
import { countProblem, shortage } from "./handover";

describe("counting a driver's cash at the office", () => {
  it("accepts the amount the records give", () => {
    expect(countProblem({ counted: 250_000, expected: 250_000, note: null })).toBeNull();
  });
  it("asks why when the count differs", () => {
    expect(countProblem({ counted: 245_000, expected: 250_000, note: null })).toBe("differenceNote");
    expect(countProblem({ counted: 245_000, expected: 250_000, note: "  " })).toBe("differenceNote");
    expect(countProblem({ counted: 245_000, expected: 250_000, note: "lipsă 50 lei, aduce mâine" })).toBeNull();
    expect(countProblem({ counted: 251_000, expected: 250_000, note: "rest dat în plus de client" })).toBeNull();
  });
  it("refuses an amount that is not one", () => {
    expect(countProblem({ counted: null, expected: 250_000, note: null })).toBe("invalidAmount");
    expect(countProblem({ counted: -1, expected: 250_000, note: "x" })).toBe("invalidAmount");
  });
  it("leaves a shortage with the driver, never a surplus", () => {
    expect(shortage({ amount: 245_000, expected: 250_000 })).toBe(5_000);
    expect(shortage({ amount: 251_000, expected: 250_000 })).toBe(0);
  });
});
