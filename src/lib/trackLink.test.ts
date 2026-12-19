import { describe, expect, it } from "vitest";
import { extractTracking } from "./courier";
import { phoneEndMatches, sameKey, trackPath } from "./trackLink";

describe("tracking links", () => {
  const s = { trackingNo: "CN-261219-0007", trackKey: "1cf8eb8ff4b4f9cd" };

  it("carry the parcel's key, and scanners still read the number", () => {
    expect(trackPath(s)).toBe("/track/CN-261219-0007?k=1cf8eb8ff4b4f9cd");
    expect(extractTracking(`https://tms.cn-deliveries.com${trackPath(s)}`)).toBe("CN-261219-0007");
  });

  it("open only with the right key", () => {
    expect(sameKey("1cf8eb8ff4b4f9cd", s.trackKey)).toBe(true);
    expect(sameKey("1CF8EB8FF4B4F9CD", s.trackKey)).toBe(true);
    expect(sameKey("1cf8eb8ff4b4f9ce", s.trackKey)).toBe(false);
    expect(sameKey("1cf8", s.trackKey)).toBe(false);
    expect(sameKey(undefined, s.trackKey)).toBe(false);
    expect(sameKey(["1cf8eb8ff4b4f9cd"], s.trackKey)).toBe(false);
  });

  it("accept the last 4 digits of either phone", () => {
    expect(phoneEndMatches("7212", ["+373 78 867 212", null])).toBe(true);
    expect(phoneEndMatches("4567", ["+373 78 867 212", "069 234 567"])).toBe(true);
    expect(phoneEndMatches("72 12", ["+373 78 867 212"])).toBe(true);
    expect(phoneEndMatches("1111", ["+373 78 867 212"])).toBe(false);
    expect(phoneEndMatches("212", ["+373 78 867 212"])).toBe(false);
    expect(phoneEndMatches("1234", [null, undefined, "12"])).toBe(false);
  });
});
