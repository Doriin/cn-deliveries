import {
  Banknote, BriefcaseBusiness, Building2, CalendarRange, ChartColumn, ClipboardList, LayoutDashboard, MapPinned, Package, PackagePlus, ScanLine, Sheet, Store, Users, type LucideIcon,
} from "lucide-react";

/** Kept outside the client menu component so server components can read it too. */
export const NAV_ICONS = {
  dashboard: LayoutDashboard, shipments: Package, newShipment: PackagePlus, scan: ScanLine, manifest: ClipboardList, planning: CalendarRange,
  reports: ChartColumn, cod: Banknote, clients: Building2, sync: Sheet, users: Users, zones: MapPinned, shop: Store, company: BriefcaseBusiness,
} satisfies Record<string, LucideIcon>;

export type NavItem = { href: string; label: string; icon: keyof typeof NAV_ICONS; badge?: number; group?: number };
