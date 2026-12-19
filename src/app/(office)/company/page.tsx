import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function CompanyPage() {
  await requireUser(OFFICE_ROLES);
  redirect("/company/staff");
}
