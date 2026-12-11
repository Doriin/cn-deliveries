import type { DocumentKind, Role } from "@prisma/client";
import { db } from "./db";
import { calendarDate, todayMD } from "./dates";
import { currentDocuments, expiry, type Expiry } from "./company";

/** Employees who still work here: no leaving date, or one that has not passed. */
export const stillHere = () => ({ OR: [{ leftAt: null }, { leftAt: { gte: calendarDate(todayMD()) } }] });

/** The documents this user may see. */
export const visibleDocuments = <T extends { adminOnly: boolean }>(docs: T[], role: Role) => docs.filter((d) => role === "ADMIN" || !d.adminOnly);

/** Accounts that can be a vehicle's driver. */
export const staffAccounts = () =>
  db.user.findMany({ where: { active: true, role: { not: "CLIENT" } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true, phone: true } });

export type Reminder = {
  href: string;
  /** The employee's name or the vehicle's plate. */
  who: string;
  /** A document, or the vehicle's technical inspection. */
  what: DocumentKind;
  title: string | null;
  date: Date;
  state: Exclude<Expiry, "none" | "ok">;
};

/** Everything that expired or runs out soon, the earliest first. */
export async function loadReminders(role: Role): Promise<Reminder[]> {
  const docs = { select: { kind: true, title: true, expiresAt: true, createdAt: true, adminOnly: true } } as const;
  const [employees, vehicles] = await Promise.all([
    db.employee.findMany({ where: stillHere(), select: { id: true, name: true, documents: docs } }),
    db.vehicle.findMany({
      where: { active: true },
      select: { id: true, plate: true, documents: docs, services: { where: { kind: "INSPECTION" }, orderBy: [{ doneAt: "desc" }, { createdAt: "desc" }], take: 1, select: { validUntil: true } } },
    }),
  ]);
  const out: Reminder[] = [];
  const add = (r: Omit<Reminder, "date" | "state">, date: Date | null | undefined) => {
    const state = expiry(date);
    if (date && (state === "soon" || state === "expired")) out.push({ ...r, date, state });
  };
  for (const e of employees) for (const d of visibleDocuments(currentDocuments(e.documents), role)) add({ href: `/company/staff/${e.id}`, who: e.name, what: d.kind, title: d.title }, d.expiresAt);
  for (const v of vehicles) {
    const href = `/company/vehicles/${v.id}`;
    add({ href, who: v.plate, what: "INSPECTION", title: null }, v.services[0]?.validUntil);
    for (const d of visibleDocuments(currentDocuments(v.documents), role)) add({ href, who: v.plate, what: d.kind, title: d.title }, d.expiresAt);
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}
