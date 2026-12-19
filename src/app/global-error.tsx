"use client";

import { useEffect, useState } from "react";
import ro from "../../messages/ro.json";
import ru from "../../messages/ru.json";
import en from "../../messages/en.json";

const TEXT = { ro: ro.common, ru: ru.common, en: en.common };
type Locale = keyof typeof TEXT;

const button = { display: "inline-flex", alignItems: "center", height: 40, padding: "0 16px", borderRadius: 8, fontSize: 14, fontWeight: 600, textDecoration: "none", cursor: "pointer" } as const;

/** Shown when even the app frame failed. It has no styles or translations of its own to lean on, so it carries both. */
export default function GlobalError() {
  const [locale, setLocale] = useState<Locale>("ro");
  useEffect(() => {
    const c = document.cookie.match(/(?:^|;\s*)locale=(\w+)/)?.[1];
    if (c && c in TEXT) setLocale(c as Locale);
  }, []);
  const t = TEXT[locale];
  return (
    <html lang={locale} style={{ colorScheme: "light" }}>
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#f3f6fa", color: "#1d2530", fontFamily: '"DM Sans Variable", system-ui, sans-serif' }}>
        <main style={{ maxWidth: 360, margin: 16, padding: 32, background: "#fff", borderRadius: 14, textAlign: "center", boxShadow: "0 0 0 1px rgb(29 37 48 / 0.1)" }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>{t.errorTitle}</h1>
          <p style={{ margin: "8px 0 24px", fontSize: 14, color: "#556173" }}>{t.errorText}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            <button type="button" onClick={() => window.location.reload()} style={{ ...button, border: 0, background: "#186adc", color: "#fff" }}>{t.retry}</button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ ...button, background: "#fff", color: "#1d2530", boxShadow: "inset 0 0 0 1px rgb(29 37 48 / 0.18)" }}>{t.home}</a>
          </div>
        </main>
      </body>
    </html>
  );
}
