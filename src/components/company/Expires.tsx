import { getLocale, getTranslations } from "next-intl/server";
import { expiry } from "@/lib/company";
import { fmtDate } from "@/lib/dates";
import { cx } from "@/components/ui";

const TONE = { ok: "text-slate-500", soon: "font-medium text-amber-800", expired: "font-medium text-red-700" };

/** Until when something is valid. It stands out only when it needs attention. `short` fits a table cell: just the date, unless it is past. */
export async function Expires({ date, short, className }: { date: Date | null | undefined; short?: boolean; className?: string }) {
  const t = await getTranslations("company");
  const locale = await getLocale();
  const state = expiry(date);
  if (state === "none") return short ? <span className="text-slate-300">—</span> : null;
  const day = fmtDate(date!, locale);
  return <span className={cx("whitespace-nowrap tabular-nums", short && state === "ok" ? "text-slate-700" : TONE[state], className)}>{short && state !== "expired" ? day : t(`expiry.${state}`, { date: day })}</span>;
}
