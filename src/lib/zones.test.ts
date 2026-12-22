import { describe, expect, it } from "vitest";
import { placeLocalities } from "./zones";

describe("placeLocalities", () => {
  const known = [{ key: "orhei", name: "Orhei", zoneId: "raioane" }, { key: "chisinau", name: "Chișinău", zoneId: "oras" }];
  it("tells which typed localities belong to another zone, until the move is confirmed", () => {
    const r = placeLocalities(["Chișinău", "or. orhei", "Codru"], known, "oras", []);
    expect(r.elsewhere).toEqual([known[0]]);
    expect(placeLocalities(["Chișinău", "or. orhei"], known, "oras", ["orhei"]).elsewhere).toEqual([]);
  });
  it("keeps the name a moved locality already has", () => {
    expect(placeLocalities(["orhei"], known, "oras", ["orhei"]).rows).toEqual([{ key: "orhei", name: "Orhei" }]);
  });
  it("takes a name typed twice once, and leaves out empty ones", () => {
    expect(placeLocalities(["Codru", "or. Codru", " "], known, "oras", []).rows).toEqual([{ key: "codru", name: "Codru" }]);
  });
  it("counts every known locality as elsewhere for a new zone", () => {
    expect(placeLocalities(["Chișinău"], known, null, []).elsewhere).toEqual([known[1]]);
  });
});
