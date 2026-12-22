import { describe, expect, it } from "vitest";
import { calendarDate as d } from "./dates";
import { countLeaveDays, currentDocuments, expiry, leaveStatus, overlaps, parseLiters, formatLiters, normalizePlate, refuelMonths, salaryMonths } from "./company";

describe("expiry", () => {
  const today = "2026-12-11";
  it("warns 30 days ahead and after the date", () => {
    expect(expiry(d("2026-12-10"), today)).toBe("expired");
    expect(expiry(d("2026-12-11"), today)).toBe("soon"); // the last valid day
    expect(expiry(d("2027-01-10"), today)).toBe("soon");
    expect(expiry(d("2027-01-11"), today)).toBe("ok");
    expect(expiry(null, today)).toBe("none");
  });
});

describe("currentDocuments", () => {
  const doc = (id: string, kind: "LICENSE" | "OTHER" | "CONTRACT", expires: string | null, created: string, title: string | null = null) => ({ id, kind, title, expiresAt: expires ? d(expires) : null, createdAt: d(created) });
  it("a renewed document replaces the old one of the same kind", () => {
    const docs = [doc("old", "LICENSE", "2026-01-01", "2016-01-01"), doc("new", "LICENSE", "2036-01-01", "2026-01-05"), doc("c", "CONTRACT", null, "2020-01-01")];
    expect(currentDocuments(docs).map((x) => x.id).sort()).toEqual(["c", "new"]);
  });
  it("other documents are told apart by their name", () => {
    const docs = [doc("a", "OTHER", "2026-01-01", "2025-01-01", "Vinietă"), doc("b", "OTHER", "2027-01-01", "2026-01-01", "vinietă "), doc("x", "OTHER", "2026-05-01", "2025-01-01", "Procură")];
    expect(currentDocuments(docs).map((x) => x.id).sort()).toEqual(["b", "x"]);
  });
  it("a newer document without a date replaces one that expired", () => {
    const docs = [doc("old", "CONTRACT", "2026-01-01", "2025-01-01"), doc("new", "CONTRACT", null, "2026-01-02")];
    expect(currentDocuments(docs).map((x) => x.id)).toEqual(["new"]);
  });
});

describe("leave", () => {
  const leave = (kind: "ANNUAL" | "SICK", start: string, end: string, days: number) => ({ kind, startDate: d(start), endDate: d(end), days });
  it("counts both ends", () => {
    expect(countLeaveDays("2026-08-03", "2026-08-16")).toBe(14);
    expect(countLeaveDays("2026-08-03", "2026-08-03")).toBe(1);
    expect(countLeaveDays("2026-08-04", "2026-08-03")).toBe(0);
  });
  it("only annual leave of this year uses up days, and shows who is away now", () => {
    const leaves = [leave("ANNUAL", "2025-12-29", "2026-01-04", 6), leave("ANNUAL", "2026-08-03", "2026-08-16", 13), leave("SICK", "2026-12-09", "2026-12-12", 4)];
    const s = leaveStatus(leaves, 28, "2026-12-11");
    expect(s).toMatchObject({ used: 13, left: 15 });
    expect(s.now?.kind).toBe("SICK");
    expect(s.next).toBeNull();
  });
  it("finds the next leave", () => {
    const s = leaveStatus([leave("ANNUAL", "2027-03-01", "2027-03-07", 7), leave("ANNUAL", "2026-12-20", "2026-12-22", 3)], 28, "2026-12-11");
    expect(s.now).toBeNull();
    expect(s.next?.startDate).toEqual(d("2026-12-20"));
    expect(s.used).toBe(3); // planned days are already taken from the year
  });
  it("sees periods that overlap", () => {
    const taken = [leave("ANNUAL", "2026-08-03", "2026-08-16", 14)];
    expect(overlaps(taken, d("2026-08-16"), d("2026-08-20"))).toBe(true);
    expect(overlaps(taken, d("2026-08-17"), d("2026-08-20"))).toBe(false);
  });
});

describe("salaryMonths", () => {
  const rate = (from: string, amount: number) => ({ fromMonth: d(`${from}-01`), amount });
  const entry = (month: string, kind: "ADVANCE" | "SALARY" | "BONUS" | "DEDUCTION", amount: number) => ({ month: d(`${month}-01`), kind, amount });
  it("what is left is the salary minus advances, payments and deductions; a bonus is extra", () => {
    const [dec, nov] = salaryMonths([rate("2026-11", 1_200_000)], [entry("2026-11", "ADVANCE", 400_000), entry("2026-11", "SALARY", 700_000), entry("2026-11", "DEDUCTION", 100_000), entry("2026-11", "BONUS", 50_000)], "2026-12");
    expect(nov).toMatchObject({ month: "2026-11", salary: 1_200_000, paid: 1_100_000, deducted: 100_000, bonus: 50_000, left: 0 });
    expect(dec).toMatchObject({ month: "2026-12", salary: 1_200_000, paid: 0, left: 1_200_000 });
  });
  it("uses the salary valid in each month", () => {
    const months = salaryMonths([rate("2026-12", 1_500_000), rate("2026-10", 1_000_000)], [], "2026-12");
    expect(months.map((m) => [m.month, m.salary])).toEqual([["2026-12", 1_500_000], ["2026-11", 1_000_000], ["2026-10", 1_000_000]]);
  });
  it("stops at the month they left, but keeps money recorded later", () => {
    expect(salaryMonths([rate("2026-09", 1_000_000)], [], "2026-12", { leftAt: d("2026-10-31") }).map((m) => m.month)).toEqual(["2026-10", "2026-09"]);
    const late = salaryMonths([rate("2026-10", 1_000_000)], [entry("2026-11", "BONUS", 100)], "2026-12", { leftAt: d("2026-10-31") });
    expect(late.map((m) => [m.month, m.salary])).toEqual([["2026-11", 0], ["2026-10", 1_000_000]]);
  });
  it("counts the first and the last month by the days worked, both ends included", () => {
    const months = salaryMonths([rate("2026-09", 1_000_000)], [], "2026-12", { hiredAt: d("2026-10-20"), leftAt: d("2026-11-15") });
    expect(months.map((m) => [m.month, m.salary, m.days])).toEqual([["2026-11", 500_000, { worked: 15, of: 30 }], ["2026-10", 387_097, { worked: 12, of: 31 }]]);
  });
  it("hired and gone in the same month", () => {
    const [m] = salaryMonths([rate("2026-11", 900_000)], [], "2026-12", { hiredAt: d("2026-11-10"), leftAt: d("2026-11-12") });
    expect(m).toMatchObject({ month: "2026-11", salary: 90_000, days: { worked: 3, of: 30 } });
  });
  it("owes the whole salary for a month worked from its first to its last day", () => {
    const months = salaryMonths([rate("2026-10", 1_000_000)], [], "2026-12", { hiredAt: d("2026-10-01"), leftAt: d("2026-11-30") });
    expect(months.map((m) => [m.month, m.salary, m.days])).toEqual([["2026-11", 1_000_000, null], ["2026-10", 1_000_000, null]]);
  });
  it("owes nothing before the hire month, but keeps an advance given then", () => {
    const work = { hiredAt: d("2026-12-01") };
    expect(salaryMonths([rate("2026-08", 1_000_000)], [], "2026-12", work).map((m) => m.month)).toEqual(["2026-12"]);
    const early = salaryMonths([rate("2026-08", 1_000_000)], [entry("2026-11", "ADVANCE", 200_000)], "2026-12", work);
    expect(early.map((m) => [m.month, m.salary, m.left])).toEqual([["2026-12", 1_000_000, 1_000_000], ["2026-11", 0, -200_000]]);
    expect(salaryMonths([rate("2026-12", 1_000_000)], [], "2026-12", { hiredAt: d("2027-01-10") })).toEqual([]);
  });
  it("is empty until a salary or a payment exists", () => {
    expect(salaryMonths([], [], "2026-12")).toEqual([]);
  });
  it("an advance for next month shows up", () => {
    expect(salaryMonths([rate("2026-12", 100)], [entry("2027-01", "ADVANCE", 40)], "2026-12").map((m) => [m.month, m.left])).toEqual([["2027-01", 60], ["2026-12", 100]]);
  });
  it("a salary set for a later month is not owed yet", () => {
    expect(salaryMonths([rate("2027-02", 100)], [], "2026-12")).toEqual([]);
  });
});

describe("fuel", () => {
  it("reads liters as printed on the receipt", () => {
    expect(parseLiters("35,47")).toBe(35_470);
    expect(parseLiters("35.470 l")).toBe(35_470);
    expect(parseLiters("40")).toBe(40_000);
    for (const bad of ["", "0", "abc", "-3", "35.4701", "1000"]) expect(parseLiters(bad)).toBeNull();
    expect(formatLiters(35_470, "ro")).toBe("35,47 l");
    expect(formatLiters(40_000, "en")).toBe("40 l");
  });
  it("groups refuels by month in Moldova time, newest first", () => {
    const at = (iso: string, milliliters: number, amount: number) => ({ filledAt: new Date(iso), milliliters, amount });
    const months = refuelMonths([at("2026-12-01T08:00:00Z", 30_000, 70_000), at("2026-11-30T22:30:00Z", 20_000, 50_000), at("2026-11-12T08:00:00Z", 10_000, 24_000)]);
    expect(months.map((m) => [m.month, m.rows.length, m.milliliters, m.amount])).toEqual([["2026-12", 2, 50_000, 120_000], ["2026-11", 1, 10_000, 24_000]]);
  });
});

describe("normalizePlate", () => {
  it("writes Moldovan plates one way", () => {
    expect(normalizePlate(" abc123 ")).toBe("ABC 123");
    expect(normalizePlate("c  ab 12")).toBe("C AB 12");
    expect(normalizePlate("ABC-123")).toBe("ABC 123");
  });
});
