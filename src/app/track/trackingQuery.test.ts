import { describe, expect, it } from "vitest";
import { parseTracking, trackingKeyIn } from "./trackingQuery";

describe("parseTracking", () => {
  it("reads the number as printed, typed or pasted", () => {
    expect(parseTracking("CN-261119-0238")).toBe("CN-261119-0238");
    expect(parseTracking("cn-261119-0238")).toBe("CN-261119-0238");
    expect(parseTracking("cn 261119 0238")).toBe("CN-261119-0238");
    expect(parseTracking(" CN2611190238 ")).toBe("CN-261119-0238");
    expect(parseTracking("2611190238")).toBe("CN-261119-0238");
    expect(parseTracking("261119-0238")).toBe("CN-261119-0238");
    expect(parseTracking("https://cn-deliveries.com/track/CN-261119-0238")).toBe("CN-261119-0238");
    expect(parseTracking("26111910238")).toBe("CN-261119-10238");
  });

  it("finds nothing in other text", () => {
    expect(parseTracking("")).toBeNull();
    expect(parseTracking("hello")).toBeNull();
    expect(parseTracking("261119")).toBeNull();
    expect(parseTracking("+373 69 123 456")).toBeNull();
  });
});

describe("trackingKeyIn", () => {
  it("keeps the key of a pasted link", () => {
    expect(trackingKeyIn("https://tms.cn-deliveries.com/track/CN-261219-0007?k=1cf8eb8ff4b4f9cd")).toBe("1cf8eb8ff4b4f9cd");
    expect(trackingKeyIn("Coletul dvs: …/track/CN-261219-0007?x=1&k=1CF8EB8FF4B4F9CD azi")).toBe("1cf8eb8ff4b4f9cd");
    expect(trackingKeyIn("CN-261219-0007")).toBeNull();
    expect(trackingKeyIn("?k=1cf8eb8ff4b4f9cdff")).toBeNull();
  });
});
