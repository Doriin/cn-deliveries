"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fuel, Store, Truck, Wallet, Warehouse, type LucideIcon } from "lucide-react";
import { useOutbox } from "@/components/courier/outbox";
import { dayNow } from "@/lib/unsent";
import { useTrail } from "./BackLink";
import { isSubScreen } from "./paths";

type Tab = "deliver" | "pickups" | "depot" | "cash" | "fuel";
const TABS: [Tab, string, LucideIcon][] = [
  ["deliver", "/courier", Truck],
  ["pickups", "/courier/pickups", Store],
  ["depot", "/courier/depot", Warehouse],
  ["cash", "/courier/cash", Wallet],
  ["fuel", "/courier/fuel", Fuel],
];

/** `deliver`: the parcels to deliver as the server knew them at `rendered`; what the driver has done since is taken off. */
export function CourierNav({ labels, counts: known, deliver }: { labels: Record<Tab, string>; counts: Partial<Record<Tab, number>>; deliver: { ids: string[]; rendered: number } }) {
  const path = usePathname();
  const router = useRouter();
  const { steps } = useOutbox();
  const counts = { ...known, deliver: dayNow({ deliver: [], retry: deliver.ids.map((id) => ({ id, address: "", cod: 0 })), delivered: [], checking: [] }, steps, deliver.rendered).left };
  useTrail();
  if (isSubScreen(path)) return null;
  return (
    <nav className="cr-nav">
      {TABS.map(([tab, href, Icon]) => (
        <Link
          key={tab}
          href={href}
          aria-current={path === href ? "page" : undefined}
          className="cr-tab"
          onClick={(e) => {
            if (path !== href) return;
            // The tab on screen: back to its top, with fresh data.
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
            router.refresh();
          }}
        >
          <i>
            <Icon aria-hidden />
            {!!counts[tab] && <u>{counts[tab]}</u>}
          </i>
          {labels[tab]}
        </Link>
      ))}
    </nav>
  );
}
