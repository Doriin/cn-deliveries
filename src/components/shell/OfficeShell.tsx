"use client";

import Link from "next/link";
import { LogOut, PackagePlus, ScanLine, Settings, ShieldCheck } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { NavLinks } from "@/components/NavLinks";
import { NAV_ICONS, type NavItem } from "@/components/navIcons";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { Logo } from "@/components/Logo";
import { MobileDrawer } from "@/components/MobileDrawer";
import { HeaderSearch } from "@/components/HeaderSearch";
import { LinkButton } from "@/components/ui";
import { PageSlot } from "@/components/PageSlot";
import { UserMenu } from "./UserMenu";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

type Props = {
  /** Daily work: the links of the top bar. */
  main: NavItem[];
  /** Set-up pages: tucked into the settings menu. */
  admin: NavItem[];
  user: { name: string; role: string };
  labels: { menu: string; search: string; scan: string; newShipment: string; logout: string; settings: string; language: string; security: string };
  children: React.ReactNode;
};

/**
 * The office frame: a top bar, which below 1024px becomes a compact bar with a slide-in menu. Built in the browser's own
 * code, not sent in pieces with the page, so a slow line cannot make React lose its place in it (see PageSlot).
 */
export function OfficeShell({ main, admin, user, labels, children }: Props) {
  const all = [...main, ...admin];
  const search = <HeaderSearch placeholder={labels.search} />;
  // Only on the phone bar: the desktop menu already lists the scan page.
  const scan = (
    <LinkButton variant="secondary" href="/scan" aria-label={labels.scan} title={labels.scan} className="sh-only-icon sh-wide">
      <ScanLine className="h-4 w-4" aria-hidden /><span>{labels.scan}</span>
    </LinkButton>
  );
  const add = (
    <LinkButton href="/shipments/new" aria-label={labels.newShipment} title={labels.newShipment} className="sh-new">
      <PackagePlus className="h-4 w-4" aria-hidden /><span>{labels.newShipment}</span>
    </LinkButton>
  );
  const account = (
    <>
      <div className="sh-pop-who"><b>{user.name}</b><span>{user.role}</span></div>
      <div className="sh-pop-row"><span>{labels.language}</span><LocaleSwitcher /></div>
      <Link href="/security"><ShieldCheck aria-hidden />{labels.security}</Link>
      <div className="sh-pop-sep" />
      <form action={logout}><button className="sh-pop-btn"><LogOut aria-hidden />{labels.logout}</button></form>
    </>
  );
  const adminLinks = admin.map((i) => {
    const Icon = NAV_ICONS[i.icon];
    return <Link key={i.href} href={i.href}><Icon aria-hidden />{i.label}</Link>;
  });
  const menu = (
    <UserMenu label={user.name} trigger={initials(user.name)}>
      {account}
    </UserMenu>
  );
  const settingsMenu = admin.length > 0 && (
    <UserMenu label={labels.settings} triggerClass="sh-link" current={admin.map((i) => i.href)} trigger={<><span className="sh-ico"><Settings aria-hidden /></span><span className="sh-lbl">{labels.settings}</span></>}>
      {adminLinks}
    </UserMenu>
  );

  const mobile = (
    <div className="sh-mobile no-print">
      <MobileDrawer label={labels.menu}>
        <div className="sh-drawer">
          <Logo />
          <NavLinks items={all} gaps />
          <div className="sh-drawer-foot">
            <div className="sh-pop-who" style={{ border: 0, margin: 0, padding: "0 0.5rem" }}><b>{user.name}</b><span>{user.role}</span></div>
            <div className="px-2"><LocaleSwitcher /></div>
            <Link href="/security" className="sh-link" style={{ height: "2.75rem", padding: "0 0.75rem" }}><span className="sh-ico"><ShieldCheck aria-hidden /></span>{labels.security}</Link>
            <form action={logout}><button className="sh-link" style={{ height: "2.75rem", padding: "0 0.75rem", width: "100%" }}><span className="sh-ico"><LogOut aria-hidden /></span>{labels.logout}</button></form>
          </div>
        </div>
      </MobileDrawer>
      <Link href="/" aria-label="CN Deliveries"><Logo /></Link>
      <div className="sh-right"><div className="sh-actions">{scan}{add}</div></div>
    </div>
  );

  return (
    <div className="sh sh-topbar">
      {mobile}
      <header className="sh-bar sh-desktop no-print">
        <Link href="/" className="flex items-center"><Logo /></Link>
        <NavLinks items={main} all={all} />
        <div className="sh-more">{settingsMenu}</div>
        <div className="sh-right">
          {search}
          <div className="sh-actions">{add}{menu}</div>
        </div>
      </header>
      <main className="sh-main"><PageSlot>{children}</PageSlot></main>
    </div>
  );
}
