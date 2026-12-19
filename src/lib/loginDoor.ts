import type { Role } from "@prisma/client";

/** The three ways in on the login page: a client to the portal, a driver to the courier app, a dispatcher to the office. */
export const DOORS = ["client", "courier", "dispatcher"] as const;
export type Door = (typeof DOORS)[number];

/** The last way in chosen on this device, so a driver's phone opens on "Șofer". */
export const DOOR_COOKIE = "login_as";

export const DOOR_HOME: Record<Door, string> = { client: "/portal", courier: "/courier", dispatcher: "/" };

/** Who may come in each way: the same roles the portal, the courier app and the office let in. */
const ENTERS: Record<Door, readonly Role[]> = { client: ["CLIENT"], courier: ["COURIER", "ADMIN"], dispatcher: ["ADMIN", "DISPATCHER"] };

export function isDoor(v: unknown): v is Door {
  return typeof v === "string" && (DOORS as readonly string[]).includes(v);
}

export function canEnter(role: Role, door: Door): boolean {
  return ENTERS[door].includes(role);
}

/** The way an account normally comes in. */
export function homeDoor(role: Role): Door {
  return role === "CLIENT" ? "client" : role === "COURIER" ? "courier" : "dispatcher";
}
