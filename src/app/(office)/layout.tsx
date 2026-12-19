import { getTranslations } from "next-intl/server";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { db } from "@/lib/db";
import { OfficeShell } from "@/components/shell/OfficeShell";
import type { NavItem } from "@/components/NavLinks";
import { PROBLEM_STATUSES } from "@/lib/status";

export default async function OfficeLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser(OFFICE_ROLES);
  const t = await getTranslations("nav");
  const problems = await db.shipment.count({ where: { status: { in: PROBLEM_STATUSES } } });
  const main: NavItem[] = [
    { href: "/", label: t("dashboard"), icon: "dashboard", group: 0 },
    { href: "/shipments", label: t("shipments"), icon: "shipments", badge: problems, group: 0 },
    { href: "/scan", label: t("scan"), icon: "scan", group: 0 },
    { href: "/manifest", label: t("manifest"), icon: "manifest", group: 0 },
    { href: "/planning", label: t("planning"), icon: "planning", group: 0 },
    { href: "/reports", label: t("reports"), icon: "reports", group: 1 },
    { href: "/cod", label: t("cod"), icon: "cod", group: 1 },
    { href: "/clients", label: t("clients"), icon: "clients", group: 1 },
    { href: "/company", label: t("company"), icon: "company", group: 1 },
  ];
  const admin: NavItem[] = [
    { href: "/sync", label: t("sync"), icon: "sync", group: 2 },
    ...(user.role === "ADMIN"
      ? ([
          { href: "/users", label: t("users"), icon: "users", group: 2 },
          { href: "/settings/zones", label: t("zones"), icon: "zones", group: 2 },
        ] as NavItem[])
      : []),
  ];
  return (
    <OfficeShell
      main={main}
      admin={admin}
      user={{ name: user.name, role: t(`role.${user.role}`) }}
      labels={{ menu: t("menu"), search: t("searchPlaceholder"), scan: t("scan"), newShipment: t("newShipment"), logout: t("logout"), settings: t("settings"), language: t("language"), security: t("security") }}
    >
      {children}
    </OfficeShell>
  );
}
