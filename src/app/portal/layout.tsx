import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LogOut, PackagePlus, Phone, ShieldCheck } from "lucide-react";
import { requireClient } from "@/lib/auth";
import { logout } from "@/app/actions/auth";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { Logo } from "@/components/Logo";
import { NavLinks, type NavItem } from "@/components/NavLinks";
import { UserMenu } from "@/components/shell/UserMenu";
import { LinkButton } from "@/components/ui";
import { PageSlot } from "@/components/PageSlot";
import { telHref } from "./tel";
import { PortalTabs } from "./PortalTabs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal");
  return { title: { default: t("nav.orders"), template: "%s · CN Deliveries" } };
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { user, client } = await requireClient();
  const t = await getTranslations("portal");
  const tn = await getTranslations("nav");
  const orders: NavItem = { href: "/portal", label: t("nav.orders"), icon: "shipments" };
  const add: NavItem = { href: "/portal/new", label: t("nav.new"), icon: "newShipment" };
  const account: NavItem = { href: "/portal/account", label: t("nav.account"), icon: "cod" };
  const shop: NavItem = { href: "/portal/integrations", label: t("shops.nav"), icon: "shop" };
  const phone = process.env.COMPANY_PHONE;
  return (
    <div className="sh sh-topbar pt">
      <header className="sh-bar pt-bar no-print">
        <Link href="/portal" className="flex items-center" aria-label="CN Deliveries"><Logo /></Link>
        <div className="pt-wide"><NavLinks items={[orders, account, shop]} all={[orders, add, account, shop]} /></div>
        <div className="sh-right">
          <span className="pt-client pt-wide">{client.name}</span>
          <div className="pt-wide"><LinkButton href={add.href} className="sh-new"><PackagePlus className="h-4 w-4" aria-hidden /><span>{add.label}</span></LinkButton></div>
          <UserMenu label={user.name} trigger={initials(user.name)}>
            <div className="sh-pop-who"><b>{user.name}</b><span>{client.name}</span></div>
            {phone && <a href={telHref(phone)}><Phone aria-hidden />{t("callUs")}<span className="ml-auto tabular-nums text-[var(--d-ink-3)]">{phone}</span></a>}
            <div className="sh-pop-row"><span>{tn("language")}</span><LocaleSwitcher /></div>
            <Link href="/security"><ShieldCheck aria-hidden />{tn("security")}</Link>
            <div className="sh-pop-sep" />
            <form action={logout}><button className="sh-pop-btn"><LogOut aria-hidden />{tn("logout")}</button></form>
          </UserMenu>
        </div>
      </header>
      <main className="sh-main pt-main"><PageSlot>{children}</PageSlot></main>
      <PortalTabs items={[{ key: "orders", href: orders.href, label: orders.label }, { key: "new", href: add.href, label: add.label }, { key: "account", href: account.href, label: account.label }, { key: "shop", href: shop.href, label: t("shops.tab") }]} />
    </div>
  );
}
