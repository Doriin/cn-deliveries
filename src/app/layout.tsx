import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { RootToaster } from "@/components/courier/Toasters";
// The company typeface (as on cn-deliveries.com), IBM Plex Mono for figures and codes, Wix Madefor for the courier app's Cyrillic.
import "@fontsource-variable/dm-sans";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource-variable/wix-madefor-text";
import "./globals.css";

export const metadata: Metadata = { title: { default: "CN Deliveries", template: "%s · CN Deliveries" } };

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1b4f98" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <RootToaster />
      </body>
    </html>
  );
}
