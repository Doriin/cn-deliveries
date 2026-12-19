import { describe, expect, it } from "vitest";
import { configProblems } from "./config";

const good = {
  NODE_ENV: "production",
  PUBLIC_URL: "https://tms.cn-deliveries.com",
  SESSION_SECRET: "a".repeat(32),
  ENCRYPTION_KEY: "b".repeat(32),
  DATABASE_URL: "postgresql://cn:3f9a1c0e7b@db:5432/cn_tms",
};

describe("configProblems", () => {
  it("lets a dev machine run without settings", () => {
    expect(configProblems({ NODE_ENV: "development" })).toEqual([]);
  });

  it("starts the live server only with all of them", () => {
    expect(configProblems(good)).toEqual([]);
    expect(configProblems({ ...good, PUBLIC_URL: "https://tms.cn-deliveries.com/" })).toEqual([]);
    expect(configProblems({ NODE_ENV: "production" })).toHaveLength(3);
  });

  it("refuses an http, empty or path address and weak or shared secrets", () => {
    expect(configProblems({ ...good, PUBLIC_URL: "http://tms.cn-deliveries.com" })[0]).toMatch(/^PUBLIC_URL/);
    expect(configProblems({ ...good, PUBLIC_URL: "" })[0]).toMatch(/^PUBLIC_URL/);
    expect(configProblems({ ...good, PUBLIC_URL: "https://evil.md/x" })[0]).toMatch(/^PUBLIC_URL/);
    expect(configProblems({ ...good, SESSION_SECRET: "change-me-to-a-long-random-string-at-least-32-chars" })[0]).toMatch(/^SESSION_SECRET/);
    expect(configProblems({ ...good, ENCRYPTION_KEY: "short" })[0]).toMatch(/^ENCRYPTION_KEY/);
    expect(configProblems({ ...good, ENCRYPTION_KEY: good.SESSION_SECRET })[0]).toMatch(/not be the same/);
    expect(configProblems({ ...good, DATABASE_URL: "postgresql://cn:cn_local_pw@db:5432/cn_tms" })[0]).toMatch(/^DATABASE_URL/);
  });
});
