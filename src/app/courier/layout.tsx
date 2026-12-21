import type { Metadata, Viewport } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { LogOut, ShieldCheck } from "lucide-react";
import { SignOut } from "@/components/courier/SignOut";
import { CourierToaster } from "@/components/courier/Toasters";
import { PageSlot } from "@/components/PageSlot";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import { setLocale } from "@/app/actions/auth";
import { LOCALES } from "@/i18n/config";
import { todayMD } from "@/lib/dates";
import { CourierNav } from "./CourierNav";
import { AccountSheet } from "./AccountSheet";
import { CallOffice, OfficePhoneProvider } from "./Office";
import { TopActions } from "./TopActions";
import { UnsentBar } from "./UnsentBar";
import { getDay, pagesToKeep } from "./day";
import { KeepDay } from "./KeepDay";

export const metadata: Metadata = {
  title: "CN Șofer",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "CN Șofer", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/180" },
};

/** The phone's status bar continues the blue top of the app. */
export const viewport: Viewport = { themeColor: "#1b4f98", width: "device-width", initialScale: 1, viewportFit: "cover" };

const LANGUAGE_NAMES: Record<string, string> = { ro: "Română", ru: "Русский", en: "English" };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/** The courier app looks the same whatever design the office uses: its styles (courier.css) stand on their own. */
export default async function CourierLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser(COURIER_APP_ROLES);
  const [t, locale, day] = await Promise.all([getTranslations("courier"), getLocale(), getDay(user.id)]);
  return (
    <OfficePhoneProvider phone={process.env.COMPANY_PHONE || null}>
      <div className="cr app-shell">
        <UnsentBar user={user.id} />
        <TopActions scanLabel={t("scanTitle")}>
          <AccountSheet initials={initials(user.name)} name={user.name} title={t("account")} closeLabel={t("close")}>
            <div className="cr-form">
              <div role="group" aria-label={t("language")} className="cr-opts" data-cols="3">
                {LOCALES.map((l) => (
                  <form key={l} action={setLocale}>
                    <button name="locale" value={l} aria-pressed={l === locale} className="cr-opt">{LANGUAGE_NAMES[l]}</button>
                  </form>
                ))}
              </div>
              <CallOffice label={t("callOffice")} button />
              <Link href="/security" className="cr-btn"><ShieldCheck aria-hidden />{t("security")}</Link>
              <SignOut user={user.id} className="cr-btn" errorClass="cr-error"><LogOut aria-hidden />{t("logout")}</SignOut>
            </div>
          </AccountSheet>
        </TopActions>
        <main className="cr-main"><PageSlot>{children}</PageSlot></main>
        <CourierNav
          labels={{ deliver: t("navDeliver"), pickups: t("navPickups"), depot: t("navDepot"), cash: t("navCash"), fuel: t("navFuel") }}
          deliver={{ ids: [...day.deliver.flatMap((g) => g.stops), ...day.retry].map((s) => s.id), rendered: day.rendered }}
          counts={{ pickups: day.pickups.length, depot: day.load.length + day.unload.length }}
        />
        <CourierToaster />
        <KeepDay user={user.id} day={todayMD()} pages={pagesToKeep(day, locale)} />
      </div>
    </OfficePhoneProvider>
  );
}
