"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Download } from "lucide-react";
import { createShopKey, type NewKeyState } from "@/app/actions/shops";
import { Alert, Button, Input, btnClass, cx } from "@/components/ui";

const PLATFORMS = ["woocommerce", "prestashop", "opencart", "shopify", "custom"] as const;
type Platform = (typeof PLATFORMS)[number];
const PLUGIN: Platform[] = ["woocommerce", "prestashop", "opencart"];

function CopyField({ value, label }: { value: string; label: string }) {
  const t = useTranslations("portal.shops");
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-stretch gap-2">
      <Input readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 font-mono text-[13px]" spellCheck={false} />
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        }}
      >
        {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        <span>{copied ? t("copied") : t("copy")}</span>
      </Button>
    </div>
  );
}

/** The client picks their shop's platform, gets a key once, and the plugin with the steps to install it. */
export function ConnectShop({ apiUrl }: { apiUrl: string }) {
  const t = useTranslations("portal.shops");
  const te = useTranslations("errors");
  const [platform, setPlatform] = useState<Platform>("woocommerce");
  const [state, run, pending] = useActionState<NewKeyState, FormData>(createShopKey, {});
  const [shown, setShown] = useState<NewKeyState | null>(null);
  const result = shown ?? (state.key ? state : null);

  if (result?.key) {
    const p = result.platform as Platform;
    const steps = PLUGIN.includes(p) ? (t.raw(`steps.${p}`) as string[]) : [];
    return (
      <div className="space-y-5">
        <div>
          <div className="mb-1.5 text-sm font-semibold text-slate-900">{t("keyTitle")} · {t(`platform.${p.toUpperCase()}`)}</div>
          <CopyField value={result.key} label={t("keyTitle")} />
          <p className="mt-2 text-[13px] text-amber-700">{t("keyOnce")}</p>
        </div>
        {PLUGIN.includes(p) ? (
          <>
            <a href={`/portal/integrations/download/${p}`} className={btnClass("primary", "md")} download><Download className="h-4 w-4" aria-hidden />{t("download")}</a>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700 marker:font-semibold marker:text-slate-400">
              {steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </>
        ) : (
          <div>
            <div className="mb-1.5 text-sm font-semibold text-slate-900">{t("apiUrl")}</div>
            <CopyField value={apiUrl} label={t("apiUrl")} />
            <p className="mt-2 text-[13px] text-slate-500">{t("apiHint")}</p>
          </div>
        )}
        <button type="button" className="text-sm font-semibold text-brand-700 hover:underline" onClick={() => { setShown({}); setPlatform("woocommerce"); }}>{t("another")}</button>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setShown(null);
        startTransition(() => run(fd));
      }}
    >
      {state.error && <Alert>{te(state.error)}</Alert>}
      <fieldset disabled={pending}>
        <legend className="mb-2 text-sm font-semibold text-slate-900">{t("platformLabel")}</legend>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map((p) => (
            <label key={p} className={cx("cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-150", platform === p ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-700 hover:border-slate-300")}>
              <input type="radio" name="platform" value={p} checked={platform === p} onChange={() => setPlatform(p)} className="sr-only" />
              {t(`platform.${p.toUpperCase()}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {platform === "shopify" ? (
        <p className="text-sm text-slate-600">{t("shopifyHint")}</p>
      ) : (
        <>
          {/* The key shows once and the plugin goes in from a computer, so a key made on a phone would be lost. */}
          <p className="text-sm font-medium text-slate-700 md:hidden">{t("fromComputer")}</p>
          <Button type="submit" disabled={pending} aria-busy={pending} className="max-md:hidden">{t("createKey")}</Button>
        </>
      )}
    </form>
  );
}
