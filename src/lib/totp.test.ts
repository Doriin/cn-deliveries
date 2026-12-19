import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, checkTotp, groupSecret, newTotpSecret, otpauthUrl, totpCode, totpStep } from "./totp";

// RFC 6238 appendix B, SHA-1: the secret is the ASCII "12345678901234567890"; the RFC shows 8 digits, apps use the last 6.
const RFC = base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it("base32 goes both ways", () => {
    expect(RFC).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(RFC).toString()).toBe("12345678901234567890");
    expect(base32Decode("gezd gnbv-gy3t qojq").toString()).toBe("1234567890");
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });

  it("matches the RFC 6238 codes", () => {
    expect(totpCode(RFC, totpStep(59_000))).toBe("287082");
    expect(totpCode(RFC, totpStep(1_111_111_109_000))).toBe("081804");
    expect(totpCode(RFC, totpStep(1_234_567_890_000))).toBe("005924");
    expect(totpCode(RFC, totpStep(2_000_000_000_000))).toBe("279037");
  });

  it("accepts a phone clock one step off, and each code only once", () => {
    const now = 1_234_567_890_000;
    const step = totpStep(now);
    expect(checkTotp(RFC, "005924", now, null)).toBe(step);
    expect(checkTotp(RFC, "005 924", now, null)).toBe(step);
    expect(checkTotp(RFC, totpCode(RFC, step - 1), now, null)).toBe(step - 1);
    expect(checkTotp(RFC, totpCode(RFC, step + 1), now, null)).toBe(step + 1);
    expect(checkTotp(RFC, totpCode(RFC, step - 2), now, null)).toBeNull();
    expect(checkTotp(RFC, "005924", now, step)).toBeNull();
    expect(checkTotp(RFC, "12345", now, null)).toBeNull();
    expect(checkTotp(RFC, "000000", now, null)).toBeNull();
  });

  it("gives the app what it scans", () => {
    const url = otpauthUrl("ana@shop.md", "ABCD");
    expect(url).toMatch(/^otpauth:\/\/totp\/CN%20Deliveries:ana%40shop\.md\?/);
    expect(new URL(url).searchParams.get("secret")).toBe("ABCD");
    expect(groupSecret("ABCDEFGHIJ")).toBe("ABCD EFGH IJ");
  });
});
