import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadStats, parsePeriod } from "@/lib/stats";
import { zoneName } from "@/lib/zones";
import { PageHeader } from "@/components/ui";
import { Performance } from "@/components/home/Performance";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("reports") };
}

/** How the last 7, 30 or 90 days went, against the period before. Kept off the homepage, which is about today. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser(OFFICE_ROLES);
  const period = parsePeriod((await searchParams).p);
  const [stats, couriers, zones, locale, t] = await Promise.all([
    loadStats(period),
    db.user.findMany({ where: { role: "COURIER" }, select: { id: true, name: true } }),
    db.zone.findMany(),
    getLocale(),
    getTranslations("home"),
  ]);
  return (
    <div className="hm">
      <PageHeader title={(await getTranslations("nav"))("reports")} subtitle={t("reportsSub")} />
      <Performance
        stats={stats}
        period={period}
        couriers={new Map(couriers.map((c) => [c.id, c.name]))}
        zones={new Map(zones.map((z) => [z.code, zoneName(z, locale)]))}
      />
    </div>
  );
}
