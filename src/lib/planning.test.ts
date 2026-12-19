import { describe, expect, it } from "vitest";
import { addVisit, daysOff, groupByPlace, isMovable, placeKey, planDay, planMoves, planTask, proposePlan, type PlaceHistory, type PlanParcel } from "./planning";

const TODAY = "2026-12-15";

const parcel = (id: string, o: Partial<PlanParcel> = {}): PlanParcel => {
  const task = o.task ?? "delivery";
  const label = o.placeLabel ?? "Cricova";
  return {
    id,
    trackingNo: `CN-${id}`,
    status: "AT_WAREHOUSE",
    courierId: null,
    task,
    place: o.place ?? placeKey(task, label, "c1"),
    placeLabel: label,
    name: "Ion",
    address: "str. Mare 1",
    weightGrams: 1000,
    codLeft: 10000,
    ...o,
  };
};

describe("planDay", () => {
  it("puts a parcel on its delivery date", () => {
    expect(planDay({ status: "AT_WAREHOUSE", desiredDate: "2026-12-17", inVan: false }, TODAY)).toBe("2026-12-17");
    expect(planDay({ status: "NEW", desiredDate: "2026-12-16", inVan: false }, TODAY)).toBe("2026-12-16");
  });

  it("puts a parcel with no date, or a late one, on today", () => {
    expect(planDay({ status: "AT_WAREHOUSE", desiredDate: null, inVan: false }, TODAY)).toBe(TODAY);
    expect(planDay({ status: "POSTPONED", desiredDate: "2026-12-10", inVan: false }, TODAY)).toBe(TODAY);
  });

  it("keeps a parcel already on its way on today, whatever its date", () => {
    expect(planDay({ status: "OUT_FOR_DELIVERY", desiredDate: "2026-12-18", inVan: true }, TODAY)).toBe(TODAY);
    expect(planDay({ status: "POSTPONED", desiredDate: "2026-12-18", inVan: true }, TODAY)).toBe(TODAY);
    expect(planDay({ status: "RETURNING", desiredDate: "2026-12-18", inVan: false }, TODAY)).toBe(TODAY);
  });
});

describe("planTask and isMovable", () => {
  it("tells pickups, deliveries and returns apart", () => {
    expect(planTask("CONFIRMED")).toBe("pickup");
    expect(planTask("AT_WAREHOUSE")).toBe("delivery");
    expect(planTask("RETURNING")).toBe("return");
  });

  it("moves only parcels still with the client or at the warehouse", () => {
    expect(isMovable({ status: "NEW", inVan: false, courierId: "a" })).toBe(true);
    expect(isMovable({ status: "AT_WAREHOUSE", inVan: false, courierId: null })).toBe(true);
    expect(isMovable({ status: "POSTPONED", inVan: true, courierId: "a" })).toBe(false);
    expect(isMovable({ status: "OUT_FOR_DELIVERY", inVan: true, courierId: "a" })).toBe(false);
    expect(isMovable({ status: "FAILED_ATTEMPT", inVan: true, courierId: "a" })).toBe(false);
  });

  it("moves a return only while nobody has it", () => {
    expect(isMovable({ status: "RETURNING", inVan: false, courierId: null })).toBe(true);
    expect(isMovable({ status: "RETURNING", inVan: false, courierId: "a" })).toBe(false);
  });
});

describe("placeKey and groupByPlace", () => {
  it("treats the same locality written differently as one place", () => {
    expect(placeKey("delivery", "s. Cricova", "c1")).toBe(placeKey("delivery", "cricova", "c2"));
    expect(placeKey("pickup", null, "c1")).not.toBe(placeKey("return", null, "c1"));
  });

  it("adds up each place and lists pickups, deliveries, no locality, then returns", () => {
    const groups = groupByPlace([
      parcel("1", { placeLabel: "Stăuceni" }),
      parcel("2", { task: "return", placeLabel: "Librăria Alfa", place: "ret:c1" }),
      parcel("3", { placeLabel: "Cricova", weightGrams: 500 }),
      parcel("4", { placeLabel: null, place: "loc:" }),
      parcel("5", { placeLabel: "cricova", place: placeKey("delivery", "cricova", "c1"), weightGrams: 250, codLeft: 0 }),
      parcel("6", { task: "pickup", placeLabel: "Librăria Alfa", place: "pick:c1" }),
    ]);
    expect(groups.map((g) => g.place)).toEqual(["pick:c1", "loc:cricova", "loc:stauceni", "loc:", "ret:c1"]);
    expect(groups[1]).toMatchObject({ weightGrams: 750, codLeft: 10000 });
    expect(groups[1]!.parcels.map((p) => p.id)).toEqual(["3", "5"]);
  });
});

describe("proposePlan", () => {
  const history = (): PlaceHistory => {
    const h: PlaceHistory = new Map();
    for (let i = 0; i < 5; i++) addVisit(h, "loc:cricova", "ana");
    addVisit(h, "loc:cricova", "ion");
    addVisit(h, "pick:c1", "ion");
    return h;
  };

  it("gives a place to the courier who goes there most", () => {
    const plan = proposePlan({ parcels: [parcel("1"), parcel("2")], couriers: ["ana", "ion"], load: new Map(), history: history() });
    expect([...plan.values()]).toEqual(["ana", "ana"]);
  });

  it("skips couriers who are not working that day", () => {
    const plan = proposePlan({ parcels: [parcel("1")], couriers: ["ion"], load: new Map(), history: history() });
    expect(plan.get("1")).toBe("ion");
  });

  it("gives a return to whoever picks up from that client", () => {
    const plan = proposePlan({ parcels: [parcel("1", { task: "return", place: "ret:c1", placeLabel: "Alfa" })], couriers: ["ana", "ion"], load: new Map(), history: history() });
    expect(plan.get("1")).toBe("ion");
  });

  it("gives a new place to the courier with the fewest parcels, counting what it gave already", () => {
    const parcels = [
      parcel("1", { place: "loc:a", placeLabel: "A" }),
      parcel("2", { place: "loc:a", placeLabel: "A" }),
      parcel("3", { place: "loc:b", placeLabel: "B" }),
    ];
    const plan = proposePlan({ parcels, couriers: ["ana", "ion"], load: new Map([["ana", 1]]), history: new Map() });
    expect(plan.get("1")).toBe("ion");
    expect(plan.get("2")).toBe("ion");
    expect(plan.get("3")).toBe("ana");
  });

  it("adds to the courier who already goes to that client or locality that day", () => {
    const plan = proposePlan({
      parcels: [parcel("1"), parcel("2", { task: "pickup", place: "pick:c1", placeLabel: "Alfa" })],
      couriers: ["ana", "ion", "dan"],
      load: new Map([["dan", 2]]),
      history: history(),
      assigned: [parcel("9", { courierId: "dan" }), parcel("8", { courierId: "dan", task: "pickup", place: "pick:c1", placeLabel: "Alfa" })],
    });
    expect(plan.get("1")).toBe("dan");
    expect(plan.get("2")).toBe("dan");
  });

  it("does not pile a whole day on the courier who knows the places", () => {
    const parcels = ["a", "b", "c", "d"].flatMap((place, n) => [0, 1, 2].map((k) => parcel(`${n}${k}`, { place: `loc:${place}`, placeLabel: place })));
    const h: PlaceHistory = new Map();
    for (const place of ["a", "b", "c", "d"]) addVisit(h, `loc:${place}`, "ana");
    const plan = proposePlan({ parcels, couriers: ["ana", "ion"], load: new Map(), history: h });
    const ana = [...plan.values()].filter((c) => c === "ana").length;
    expect(ana).toBeLessThanOrEqual(Math.ceil((12 / 2) * 1.25));
    expect(ana).toBeGreaterThanOrEqual(6);
  });

  it("proposes nothing when nobody works", () => {
    expect(proposePlan({ parcels: [parcel("1")], couriers: [], load: new Map(), history: history() }).size).toBe(0);
  });
});

describe("daysOff and planMoves", () => {
  it("marks the days inside a leave, both ends included", () => {
    const off = daysOff([{ userId: "ana", start: "2026-12-16", end: "2026-12-17" }], ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
    expect([...off]).toEqual(["ana|2026-12-16", "ana|2026-12-17"]);
  });

  it("saves only parcels whose courier changed on the board", () => {
    const parcels = [parcel("1"), parcel("2", { courierId: "ana" }), parcel("3", { courierId: "ion" })];
    expect(planMoves(parcels, { "1": "ion", "2": "ana", "3": null })).toEqual([
      { id: "1", from: null, to: "ion", status: "AT_WAREHOUSE" },
      { id: "3", from: "ion", to: null, status: "AT_WAREHOUSE" },
    ]);
  });
});
