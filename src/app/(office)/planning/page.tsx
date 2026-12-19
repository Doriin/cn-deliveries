import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { addDays, calendarDate, fmtDayLong, isDay, todayMD } from "@/lib/dates";
import { loadPlan } from "@/lib/planningData";
import { PageHeader } from "@/components/ui";
import { PlanBoard, type BoardCourier } from "./PlanBoard";

const weekday = (day: string, locale: string) =>
  calendarDate(day).toLocaleDateString(locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "ro-MD", { timeZone: "UTC", weekday: "short", day: "numeric" });

/** A short stable fingerprint, so the board starts over when the saved plan changes. */
const fingerprint = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
};

export default async function PlanningPage({ searchParams }: { searchParams: Promise<{ from?: string; d?: string }> }) {
  await requireUser(OFFICE_ROLES);
  const sp = await searchParams;
  const t = await getTranslations("planning");
  const locale = await getLocale();
  const today = todayMD();
  const from = isDay(sp.from) && sp.from > today ? sp.from : today;
  const last = addDays(from, 6);
  const day = isDay(sp.d) && sp.d >= from && sp.d <= last ? sp.d : from;
  const prev = addDays(from, -7) < today ? today : addDays(from, -7);
  const plan = await loadPlan(from, day);
  const off = new Set(plan.off);
  const href = (f: string, d: string) => `/planning?${new URLSearchParams({ ...(f !== today && { from: f }), d })}`;
  const dayName = (d: string) => (d === today ? t("today") : d === addDays(today, 1) ? t("tomorrow") : weekday(d, locale));

  // Every working courier has a column; one on leave or switched off only while they have parcels that day.
  const onDay = (id: string) => plan.parcels.some((p) => p.courierId === id) || (plan.busy[id] ?? 0) > 0;
  const columns: BoardCourier[] = plan.couriers
    .map((c) => ({ id: c.id, name: c.name, off: off.has(`${c.id}|${day}`), inactive: !c.active }))
    .filter((c) => (!c.off && !c.inactive) || onDay(c.id))
    .sort((a, b) => Number(a.off || a.inactive) - Number(b.off || b.inactive));
  const warnings = columns.filter((c) => c.off).map((c) => ({ name: c.name, count: plan.parcels.filter((p) => p.courierId === c.id).length + (plan.busy[c.id] ?? 0) }));

  return (
    <div className="pl-page">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <section className="pl-week ui-card" aria-label={t("week")}>
        <header className="pl-week-head">
          <h2>{t("week")}</h2>
          <div className="pl-week-nav">
            {from > today ? (
              <Link href={href(prev, prev)} className="pl-arrow" aria-label={t("prevWeek")} title={t("prevWeek")}>
                <ChevronLeft aria-hidden />
              </Link>
            ) : (
              <span className="pl-arrow" aria-hidden data-off />
            )}
            {from > today && <Link href={href(today, today)} className="pl-today">{t("thisWeek")}</Link>}
            <Link href={href(addDays(from, 7), addDays(from, 7))} className="pl-arrow" aria-label={t("nextWeek")} title={t("nextWeek")}>
              <ChevronRight aria-hidden />
            </Link>
          </div>
        </header>
        <div className="pl-week-scroll">
          <table className="pl-grid">
            <thead>
              <tr>
                <th scope="col" className="pl-name">{t("courier")}</th>
                {plan.days.map((d) => (
                  <th key={d} scope="col" data-on={d === day || undefined}>
                    <Link href={href(from, d)} aria-current={d === day ? "date" : undefined}>{dayName(d)}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plan.couriers.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="pl-name">
                    {c.name}
                    {!c.active && <span className="pl-muted"> · {t("inactive")}</span>}
                  </th>
                  {plan.days.map((d) => {
                    const n = plan.counts[`${c.id}|${d}`] ?? 0;
                    const isOff = off.has(`${c.id}|${d}`);
                    return (
                      <td key={d} data-on={d === day || undefined} data-off={isOff || undefined}>
                        <Link href={href(from, d)} aria-label={t("cell", { name: c.name, day: dayName(d), count: isOff ? t("off") : t("parcels", { count: n }) })}>
                          {isOff ? <span className="pl-offtag">{t("off")}{n > 0 && ` · ${n}`}</span> : n || <span className="pl-zero">·</span>}
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="pl-name">{t("unassigned")}</th>
                {plan.days.map((d) => {
                  const n = plan.counts[`|${d}`] ?? 0;
                  return (
                    <td key={d} data-on={d === day || undefined} data-warn={n > 0 || undefined}>
                      <Link href={href(from, d)} aria-label={t("cell", { name: t("unassigned"), day: dayName(d), count: t("parcels", { count: n }) })}>
                        {n || <span className="pl-zero">·</span>}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <h2 className="pl-day-title">{t("dayTitle", { day: fmtDayLong(calendarDate(day), locale).replace(/^./, (c) => c.toUpperCase()) })}</h2>
      <PlanBoard
        key={fingerprint(day + plan.parcels.map((p) => `${p.id}:${p.courierId ?? ""}`).join())}
        columns={columns}
        parcels={plan.parcels}
        busy={plan.busy}
        proposal={plan.proposal}
        warnings={warnings}
      />
    </div>
  );
}

