import { describe, expect, it } from "vitest";
import { anonymousBodyRefused, MAX_ANONYMOUS_BODY } from "./requestLimits";

describe("anonymousBodyRefused", () => {
  it("lets small requests through", () => {
    expect(anonymousBodyRefused("POST", "812", null)).toBe(false);
    expect(anonymousBodyRefused("POST", String(MAX_ANONYMOUS_BODY), null)).toBe(false);
    expect(anonymousBodyRefused("POST", null, null)).toBe(false);
    expect(anonymousBodyRefused("GET", "99999999", null)).toBe(false);
  });

  it("turns away large or unknown-size bodies", () => {
    expect(anonymousBodyRefused("POST", String(MAX_ANONYMOUS_BODY + 1), null)).toBe(true);
    expect(anonymousBodyRefused("POST", "22000000", null)).toBe(true);
    expect(anonymousBodyRefused("PUT", "abc", null)).toBe(true);
    expect(anonymousBodyRefused("POST", null, "chunked")).toBe(true);
  });
});
