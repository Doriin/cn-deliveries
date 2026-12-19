import { afterEach, describe, expect, it, vi } from "vitest";
import { seal, unseal } from "./seal";

afterEach(() => vi.unstubAllEnvs());

describe("seal", () => {
  it("uses ENCRYPTION_KEY, so a new SESSION_SECRET keeps stored secrets readable", () => {
    vi.stubEnv("SESSION_SECRET", "s".repeat(32));
    vi.stubEnv("ENCRYPTION_KEY", "k".repeat(32));
    const sealed = seal("JBSWY3DPEHPK3PXP");
    expect(sealed.startsWith("v2.")).toBe(true);
    vi.stubEnv("SESSION_SECRET", "t".repeat(32));
    expect(unseal(sealed)).toBe("JBSWY3DPEHPK3PXP");
    vi.stubEnv("ENCRYPTION_KEY", "j".repeat(32));
    expect(unseal(sealed)).toBeNull();
  });

  it("still opens older values made with SESSION_SECRET", () => {
    vi.stubEnv("SESSION_SECRET", "s".repeat(32));
    vi.stubEnv("ENCRYPTION_KEY", "");
    vi.stubEnv("NODE_ENV", "development");
    const old = seal("token");
    expect(old.startsWith("v1.")).toBe(true);
    vi.stubEnv("ENCRYPTION_KEY", "k".repeat(32));
    expect(unseal(old)).toBe("token");
  });

  it("refuses to write without ENCRYPTION_KEY on the live server", () => {
    vi.stubEnv("ENCRYPTION_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => seal("x")).toThrow(/ENCRYPTION_KEY/);
  });
});
