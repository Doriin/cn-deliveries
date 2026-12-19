"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ICONS, type NavItem } from "./navIcons";

export type { NavItem };

/** The most specific menu entry matching the address (so /shipments/new doesn't also light up /shipments). */
export function useCurrentHref(hrefs: string[]) {
  const path = usePathname();
  const matches = (h: string) => (h === "/" ? path === "/" : path === h || path.startsWith(h + "/"));
  return hrefs.filter(matches).sort((a, b) => b.length - a.length)[0];
}

/** Menu links: the top bar, the slide-in menu and the client portal place and draw them. */
export function NavLinks({ items, all, gaps }: {
  items: NavItem[];
  /** every link in the app, to decide which one is current */
  all?: NavItem[];
  gaps?: boolean;
}) {
  const best = useCurrentHref((all ?? items).map((i) => i.href));
  return (
    <nav className="sh-nav">
      {items.map((i, n) => {
        const on = best === i.href;
        const Icon = NAV_ICONS[i.icon];
        return (
          <span key={i.href} className="contents">
            {gaps && n > 0 && i.group !== items[n - 1].group && <span className="sh-gap" aria-hidden />}
            <Link href={i.href} aria-current={on ? "page" : undefined} className="sh-link" title={i.label}>
              <span className="sh-ico" aria-hidden><Icon aria-hidden /></span>
              <span className="sh-lbl">{i.label}</span>
              {!!i.badge && <span className="sh-badge">{i.badge}</span>}
            </Link>
          </span>
        );
      })}
    </nav>
  );
}
