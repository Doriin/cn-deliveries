"use client";

import Link from "next/link";
import { Package, PackagePlus, Store, Wallet } from "lucide-react";
import { useCurrentHref } from "@/components/NavLinks";

const ICONS = { orders: Package, new: PackagePlus, account: Wallet, shop: Store };

/** The portal's menu on phones. */
export function PortalTabs({ items }: { items: { key: keyof typeof ICONS; href: string; label: string }[] }) {
  const current = useCurrentHref(items.map((i) => i.href));
  return (
    <nav className="pt-tabs no-print">
      {items.map(({ key, href, label }) => {
        const Icon = ICONS[key];
        return <Link key={key} href={href} aria-current={current === href ? "page" : undefined} className="pt-tab"><Icon aria-hidden />{label}</Link>;
      })}
    </nav>
  );
}
