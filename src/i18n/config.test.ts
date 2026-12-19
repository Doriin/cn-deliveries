import { describe, expect, it } from "vitest";
import { localeFromHeader } from "./config";

describe("language for a visitor without a saved choice", () => {
  it("takes the phone's language when we have it", () => {
    expect(localeFromHeader("ru-RU,ru;q=0.9,en;q=0.8")).toBe("ru");
    expect(localeFromHeader("en-US,en;q=0.9")).toBe("en");
    expect(localeFromHeader("ro-MD,ru;q=0.5")).toBe("ro");
  });
  it("follows the order of preference", () => {
    expect(localeFromHeader("de-DE,en;q=0.5,ru;q=0.9")).toBe("ru");
  });
  it("falls back to Romanian", () => {
    expect(localeFromHeader("de-DE,fr;q=0.8")).toBe("ro");
    expect(localeFromHeader(null)).toBe("ro");
    expect(localeFromHeader("")).toBe("ro");
  });
});
