"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { DocumentKind, LeaveKind, SalaryEntryKind, ServiceKind } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { countLeaveDays, EMPLOYEE_DOCUMENTS, LEAVE_KINDS, normalizePlate, overlaps, parseLiters, SALARY_KINDS, VEHICLE_DOCUMENTS } from "@/lib/company";
import { calendarDate, dayBounds, isMonth, todayMD } from "@/lib/dates";
import { bool, date, dateInput, int, str } from "@/lib/form";
import { parseMDL } from "@/lib/money";
import { normalizePhone } from "@/lib/text";
import { deleteFiles, saveDocumentFiles, saveImageFile } from "@/lib/uploads";
import type { FormState } from "@/components/ActionForm";

const refresh = () => revalidatePath("/company", "layout");
/** An amount that must be more than zero, bani. */
const amountOf = (form: FormData, name = "amount") => parseMDL(str(form, name)) || null;

/* ---------- employees ---------- */

export async function saveEmployee(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(OFFICE_ROLES);
  const id = str(form, "id");
  const name = str(form, "name");
  const userId = str(form, "userId");
  const phone = str(form, "phone");
  const hiredAt = date(form, "hiredAt");
  const leftAt = date(form, "leftAt");
  const leaveDays = int(form, "leaveDays", NaN);
  if (!name) return { error: "nameRequired" };
  if (hiredAt && leftAt && leftAt < hiredAt) return { error: "endBeforeStart" };
  if (!(leaveDays >= 0 && leaveDays <= 365)) return { error: "invalidDays" };
  if (userId) {
    const account = await db.user.findUnique({ where: { id: userId }, include: { employee: { select: { id: true } } } });
    if (!account || account.role === "CLIENT") return { error: "notFound" };
    if (account.employee && account.employee.id !== id) return { error: "accountTaken" };
  }
  const data = { name, userId, position: str(form, "position"), phone: phone && normalizePhone(phone), hiredAt, leftAt, leaveDays, notes: str(form, "notes") };
  if (id && !(await db.employee.findUnique({ where: { id }, select: { id: true } }))) return { error: "notFound" };
  const saved = id ? await db.employee.update({ where: { id }, data }) : await db.employee.create({ data });
  refresh();
  redirect(`/company/staff/${saved.id}`);
}

/** Only for a file made by mistake: one with documents, leave or salary records stays, with a leaving date. */
export async function deleteEmployee(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN"]);
  const gone = await db.employee.deleteMany({ where: { id: str(form, "id") ?? "", documents: { none: {} }, leaves: { none: {} }, salaryRates: { none: {} }, salaryEntries: { none: {} } } });
  if (gone.count === 0) return { error: "recordInUse" };
  refresh();
  redirect("/company/staff");
}

/* ---------- documents, for employees and vehicles ---------- */

export async function addDocument(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const employeeId = str(form, "employeeId");
  const vehicleId = employeeId ? null : str(form, "vehicleId");
  const owner = employeeId
    ? await db.employee.findUnique({ where: { id: employeeId }, select: { id: true } })
    : await db.vehicle.findUnique({ where: { id: vehicleId ?? "" }, select: { id: true } });
  if (!owner) return { error: "notFound" };
  const kind = str(form, "kind") as DocumentKind;
  if (!(employeeId ? EMPLOYEE_DOCUMENTS : VEHICLE_DOCUMENTS).includes(kind)) return { error: "requiredFields" };
  const title = str(form, "title");
  if (kind === "OTHER" && !title) return { error: "documentNameRequired" };
  let files: string[];
  try {
    files = await saveDocumentFiles(form.getAll("files"), employeeId ? "staff" : "vehicle");
  } catch {
    return { error: "invalidDocument" };
  }
  if (files.length === 0) return { error: "fileRequired" };
  await db.companyDocument.create({
    data: {
      employeeId, vehicleId, kind, files,
      title: kind === "OTHER" ? title : null,
      // An inspection report runs out with the inspection itself, which is recorded apart.
      expiresAt: kind === "INSPECTION" ? null : date(form, "expiresAt"),
      adminOnly: user.role === "ADMIN" && bool(form, "adminOnly"),
      createdById: user.id,
    },
  });
  refresh();
  return { ok: true };
}

/** Corrects a document's name, date or who sees it, or deletes it with its files (`op=delete`). */
export async function changeDocument(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const doc = await db.companyDocument.findUnique({ where: { id: str(form, "id") ?? "" } });
  if (!doc || (doc.adminOnly && user.role !== "ADMIN")) return { error: "notFound" };
  if (str(form, "op") === "delete") {
    await db.companyDocument.delete({ where: { id: doc.id } });
    await deleteFiles(doc.files);
  } else {
    const title = str(form, "title");
    if (doc.kind === "OTHER" && !title) return { error: "documentNameRequired" };
    await db.companyDocument.update({
      where: { id: doc.id },
      data: {
        ...(doc.kind === "OTHER" && { title }),
        ...(doc.kind !== "INSPECTION" && { expiresAt: date(form, "expiresAt") }),
        ...(user.role === "ADMIN" && { adminOnly: bool(form, "adminOnly") }),
      },
    });
  }
  refresh();
  return { ok: true };
}

/* ---------- leave ---------- */

export async function addLeave(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const employee = await db.employee.findUnique({ where: { id: str(form, "employeeId") ?? "" }, include: { leaves: { select: { startDate: true, endDate: true } } } });
  if (!employee) return { error: "notFound" };
  const kind = str(form, "kind") as LeaveKind;
  const startDate = date(form, "startDate");
  const endDate = date(form, "endDate");
  if (!LEAVE_KINDS.includes(kind) || !startDate || !endDate) return { error: "requiredFields" };
  if (endDate < startDate) return { error: "endBeforeStart" };
  const all = countLeaveDays(dateInput(startDate), dateInput(endDate));
  const days = int(form, "days", all);
  if (days < 0 || days > all) return { error: "invalidDays" };
  if (overlaps(employee.leaves, startDate, endDate)) return { error: "leaveOverlaps" };
  await db.leave.create({ data: { employeeId: employee.id, kind, startDate, endDate, days, note: str(form, "note"), createdById: user.id } });
  refresh();
  return { ok: true };
}

export async function deleteLeave(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(OFFICE_ROLES);
  await db.leave.deleteMany({ where: { id: str(form, "id") ?? "" } });
  refresh();
  return { ok: true };
}

/* ---------- salaries: admins only ---------- */

/** Sets the monthly salary from a month on. Doing it again for the same month corrects it. */
export async function saveSalary(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN"]);
  const employeeId = str(form, "employeeId") ?? "";
  const month = str(form, "month");
  const amount = amountOf(form);
  if (!(await db.employee.findUnique({ where: { id: employeeId }, select: { id: true } }))) return { error: "notFound" };
  if (!isMonth(month)) return { error: "requiredFields" };
  if (amount === null) return { error: "invalidAmount" };
  const fromMonth = calendarDate(`${month}-01`);
  await db.salaryRate.upsert({ where: { employeeId_fromMonth: { employeeId, fromMonth } }, create: { employeeId, fromMonth, amount }, update: { amount } });
  refresh();
  return { ok: true };
}

export async function deleteSalary(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN"]);
  await db.salaryRate.deleteMany({ where: { id: str(form, "id") ?? "" } });
  refresh();
  return { ok: true };
}

export async function addSalaryEntry(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(["ADMIN"]);
  const employeeId = str(form, "employeeId") ?? "";
  const month = str(form, "month");
  const kind = str(form, "kind") as SalaryEntryKind;
  const amount = amountOf(form);
  const paidAt = date(form, "paidAt");
  if (!(await db.employee.findUnique({ where: { id: employeeId }, select: { id: true } }))) return { error: "notFound" };
  if (!isMonth(month) || !SALARY_KINDS.includes(kind) || !paidAt) return { error: "requiredFields" };
  if (amount === null) return { error: "invalidAmount" };
  await db.salaryEntry.create({ data: { employeeId, month: calendarDate(`${month}-01`), kind, amount, paidAt, note: str(form, "note"), recordedById: user.id } });
  refresh();
  return { ok: true };
}

export async function deleteSalaryEntry(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN"]);
  await db.salaryEntry.deleteMany({ where: { id: str(form, "id") ?? "" } });
  refresh();
  return { ok: true };
}

/* ---------- vehicles ---------- */

const isDriver = async (id: string) => !!(await db.user.findFirst({ where: { id, role: { not: "CLIENT" } }, select: { id: true } }));

export async function saveVehicle(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(OFFICE_ROLES);
  const id = str(form, "id");
  const name = str(form, "name");
  const plate = normalizePlate(str(form, "plate") ?? "");
  const driverId = str(form, "driverId");
  const yearText = str(form, "year");
  const year = yearText ? Number(yearText) : null;
  if (!name || !plate) return { error: "requiredFields" };
  if (year !== null && !(Number.isInteger(year) && year >= 1950 && year <= Number(todayMD().slice(0, 4)) + 1)) return { error: "invalidYear" };
  if (driverId && !(await isDriver(driverId))) return { error: "notFound" };
  const clash = await db.vehicle.findUnique({ where: { plate }, select: { id: true } });
  if (clash && clash.id !== id) return { error: "plateTaken" };
  if (id && !(await db.vehicle.findUnique({ where: { id }, select: { id: true } }))) return { error: "notFound" };
  const data = { name, plate, year, driverId, vin: str(form, "vin")?.toUpperCase() ?? null, notes: str(form, "notes"), active: id ? bool(form, "active") : true };
  const saved = id ? await db.vehicle.update({ where: { id }, data }) : await db.vehicle.create({ data });
  refresh();
  revalidatePath("/courier/fuel");
  redirect(`/company/vehicles/${saved.id}`);
}

/** Only for a vehicle added by mistake: one with a history is marked as no longer used. */
export async function deleteVehicle(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN"]);
  const gone = await db.vehicle.deleteMany({ where: { id: str(form, "id") ?? "", documents: { none: {} }, services: { none: {} }, refuels: { none: {} } } });
  if (gone.count === 0) return { error: "recordInUse" };
  refresh();
  redirect("/company/vehicles");
}

export async function addService(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser(OFFICE_ROLES);
  const vehicleId = str(form, "vehicleId") ?? "";
  const kind = str(form, "kind") as ServiceKind;
  const doneAt = date(form, "doneAt");
  const validUntil = kind === "INSPECTION" ? date(form, "validUntil") : null;
  const km = str(form, "odometerKm")?.replace(/[\s.]/g, "") ?? null;
  if (!(await db.vehicle.findUnique({ where: { id: vehicleId }, select: { id: true } }))) return { error: "notFound" };
  if ((kind !== "INSPECTION" && kind !== "OIL_CHANGE") || !doneAt || (kind === "INSPECTION" && !validUntil)) return { error: "requiredFields" };
  if (dateInput(doneAt) > todayMD()) return { error: "dateInFuture" };
  if (validUntil && validUntil <= doneAt) return { error: "endBeforeStart" };
  if (km !== null && !/^\d{1,7}$/.test(km)) return { error: "invalidKm" };
  await db.vehicleService.create({ data: { vehicleId, kind, doneAt, validUntil, odometerKm: km === null ? null : Number(km), note: str(form, "note"), createdById: user.id } });
  refresh();
  return { ok: true };
}

export async function deleteService(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(OFFICE_ROLES);
  await db.vehicleService.deleteMany({ where: { id: str(form, "id") ?? "" } });
  refresh();
  return { ok: true };
}

/** The office adds a refuel the driver forgot, or corrects one (`id`), or deletes it (`op=delete`). */
export async function saveRefuel(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(OFFICE_ROLES);
  const id = str(form, "id");
  const old = id ? await db.refuel.findUnique({ where: { id } }) : null;
  if (id && !old) return { error: "notFound" };
  if (old && str(form, "op") === "delete") {
    await db.refuel.delete({ where: { id: old.id } });
    if (old.photoPath) await deleteFiles([old.photoPath]);
    refresh();
    revalidatePath("/courier/fuel");
    return { ok: true };
  }
  const vehicleId = old?.vehicleId ?? str(form, "vehicleId") ?? "";
  const day = date(form, "day");
  const milliliters = parseLiters(str(form, "liters"));
  const amount = amountOf(form);
  const driverId = str(form, "driverId");
  if (!old && !(await db.vehicle.findUnique({ where: { id: vehicleId }, select: { id: true } }))) return { error: "notFound" };
  if (!day) return { error: "requiredFields" };
  if (dateInput(day) > todayMD()) return { error: "dateInFuture" };
  if (milliliters === null) return { error: "invalidLiters" };
  if (amount === null) return { error: "invalidAmount" };
  if (driverId && !(await isDriver(driverId))) return { error: "notFound" };
  // Keep the moment the driver sent it, unless the day was corrected.
  const filledAt = old && todayMD(old.filledAt) === dateInput(day) ? old.filledAt : new Date(dayBounds(dateInput(day)).start.getTime() + 12 * 3600e3);
  let photoPath: string | null;
  try {
    photoPath = await saveImageFile(form.get("photo"), "fuel");
  } catch {
    return { error: "invalidFile" };
  }
  const data = { milliliters, amount, driverId, filledAt, ...(photoPath && { photoPath }) };
  if (old) {
    await db.refuel.update({ where: { id: old.id }, data });
    if (photoPath && old.photoPath) await deleteFiles([old.photoPath]);
  } else {
    await db.refuel.create({ data: { ...data, vehicleId } });
  }
  refresh();
  revalidatePath("/courier/fuel");
  return { ok: true };
}
