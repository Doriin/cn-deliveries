import { describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { COURIER_APP_ROLES, OFFICE_ROLES } from "./auth";
import { DOORS, canEnter, homeDoor, isDoor } from "./loginDoor";

const ROLES: Role[] = ["ADMIN", "DISPATCHER", "COURIER", "CLIENT"];
const allowed = (door: (typeof DOORS)[number]) => ROLES.filter((r) => canEnter(r, door));

describe("login doors", () => {
  it("let in the same roles as the pages behind them", () => {
    expect(allowed("client")).toEqual(["CLIENT"]);
    expect(allowed("courier").sort()).toEqual([...COURIER_APP_ROLES].sort());
    expect(allowed("dispatcher").sort()).toEqual([...OFFICE_ROLES].sort());
  });

  it("every account can come in its own way", () => {
    for (const role of ROLES) expect(canEnter(role, homeDoor(role))).toBe(true);
    expect(homeDoor("ADMIN")).toBe("dispatcher");
  });

  it("knows only the three ways", () => {
    for (const door of DOORS) expect(isDoor(door)).toBe(true);
    for (const other of ["", "admin", "Client", null, undefined, 1]) expect(isDoor(other)).toBe(false);
  });
});
