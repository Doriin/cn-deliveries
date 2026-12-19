import { describe, expect, it } from "vitest";
import { arrangeStops, groupByPlace, streetKey } from "./routeOrder";

const stop = (id: string, locality: string | null, address: string | null) => ({ id, locality, address });
const ids = (l: { id: string }[]) => l.map((s) => s.id).join("");

describe("route order", () => {
  it("finds a street by its name, not by its kind", () => {
    expect(streetKey("bd. Moscova 77, ap. 76")).toBe("moscova 77, ap. 76");
    expect(streetKey("str. Ștefan cel Mare 1")).toBe("stefan cel mare 1");
    expect(streetKey("str.Pușkin 10")).toBe("puskin 10");
    expect(streetKey("ул. Пушкина 10")).toBe("пушкина 10");
    // Names that only begin like a kind of street stay whole.
    expect(streetKey("Albișoara 4")).toBe("albisoara 4");
    expect(streetKey(null)).toBe("");
  });
  it("goes by locality, street and house number", () => {
    const stops = [
      stop("e", null, "str. Unirii 1"),
      stop("c", "Chișinău", "str. Pușkin 107"),
      stop("d", "Durlești", "str. Codrilor 5"),
      stop("a", "Botanica", "str. Ion Creangă 33"),
      stop("b", "Chișinău", "bd. Pușkin 9"),
    ];
    expect(ids(arrangeStops(stops))).toBe("abcde");
  });
  it("keeps the office's order and puts newer stops beside their locality", () => {
    const stops = [
      stop("a", "Botanica", "str. A 1"),
      stop("b", "Chișinău", "str. B 1"),
      stop("c", "Durlești", "str. C 1"),
      stop("n", "chisinau", "str. N 1"),
      stop("z", "Ialoveni", "str. Z 1"),
    ];
    expect(ids(arrangeStops(stops, ["c", "b", "gone", "a"]))).toBe("cbnaz");
  });
  it("does not change the list it was given", () => {
    const stops = [stop("b", "B", "1"), stop("a", "A", "1")];
    arrangeStops(stops, ["a"]);
    expect(ids(stops)).toBe("ba");
  });
  it("puts neighbours from one locality under one heading", () => {
    const groups = groupByPlace([stop("a", "Chișinău", "1"), stop("b", "Chisinau", "2"), stop("c", "Durlești", "3"), stop("d", "Chișinău", "4")]);
    expect(groups.map((g) => [g.locality, ids(g.stops)])).toEqual([["Chișinău", "ab"], ["Durlești", "c"], ["Chișinău", "d"]]);
  });
});
