import {
  Banknote, BriefcaseBusiness, Building2, CalendarRange, ClipboardList, LayoutDashboard, MapPinned, Package, PackagePlus, Palette, ScanLine, Sheet, Store, Users, type LucideIcon,
} from "lucide-react";

/** Kept outside the client menu component so server components can read it too. */
export const NAV_ICONS = {
  dashboard: LayoutDashboard, shipments: Package, newShipment: PackagePlus, scan: ScanLine, manifest: ClipboardList, planning: CalendarRange,
  cod: Banknote, clients: Building2, sync: Sheet, users: Users, zones: MapPinned, design: Palette, shop: Store, company: BriefcaseBusiness,
} satisfies Record<string, LucideIcon>;

export type NavItem = { href: string; label: string; short?: string; icon: keyof typeof NAV_ICONS; badge?: number; group?: number };
