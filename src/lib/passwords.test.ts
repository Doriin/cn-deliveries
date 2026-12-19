import { describe, expect, it } from "vitest";
import { LOGIN_WINDOW_MS, minutesToWait, passwordProblem } from "./passwords";

describe("passwordProblem", () => {
  it("wants at least 10 characters and at most 72 bytes", () => {
    expect(passwordProblem("short1!")).toBe("passwordTooShort");
    expect(passwordProblem("admin123")).toBe("passwordTooShort");
    expect(passwordProblem("x".repeat(30) + "y".repeat(30) + "ă".repeat(10))).toBe("passwordTooLong");
    expect(passwordProblem("vin roșu la Orhei")).toBeNull();
  });

  it("refuses passwords that are guessed first", () => {
    for (const p of ["1234567890", "0987654321", "5678901234", "qwertyuiop", "Parola1234", "CN-Deliveries", "aaaaaaaaaaaa", "abababababab"]) {
      expect(passwordProblem(p), p).toBe("passwordTooWeak");
    }
  });

  it("refuses the person's own email or name", () => {
    expect(passwordProblem("ion.popescu2026", { email: "ion.popescu@gmail.com" })).toBe("passwordTooWeak");
    expect(passwordProblem("Vasilescu1234", { name: "Ion Vasilescu" })).toBe("passwordTooWeak");
    expect(passwordProblem("camion verde 7", { email: "ion@cn.md", name: "Ion Vasilescu" })).toBeNull();
  });
});

describe("minutesToWait", () => {
  const now = Date.UTC(2026, 11, 19, 12, 0);
  const ago = (min: number) => new Date(now - min * 60_000);
  it("opens when the oldest counted failure leaves the 15-minute window", () => {
    expect(minutesToWait([ago(1), ago(2), ago(3), ago(4)], 5, now)).toBe(0);
    expect(minutesToWait([ago(1), ago(2), ago(3), ago(4), ago(5)], 5, now)).toBe(10);
    expect(minutesToWait([ago(0), ago(0), ago(0), ago(0), ago(0.5)], 5, now)).toBe(15);
    expect(minutesToWait([ago(1), ago(1), ago(1), ago(1), ago(LOGIN_WINDOW_MS / 60_000)], 5, now)).toBe(0);
  });
});
