import Link from "next/link";
import type { Prisma, ShipmentStatus } from "@prisma/client";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, PackageSearch, Search, SearchX } from "lucide-react";
import { FilterBar } from "@/app/(office)/shipments/FilterBar";
import { RowLink } from "@/app/(office)/shipments/RowLink";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState, Input, LinkButton, PageHeader, Table, Td, Th, Tracking, cx } from "@/components/ui";
import { requireClient } from "@/lib/auth";
import { chargedFees } from "@/lib/clientAccounts";
import { fmtDate, fmtDayShort } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";
import { shipmentWhere, statusWhere } from "@/lib/shipmentFilters";
import { PROBLEM_STATUSES } from "@/lib/status";
import { StatusTabs } from "@/components/StatusTabs";

const TABS = ["ACTIVE", "PROBLEMS", "DELIVERED", "RETURNED", "ALL"] as const;
const PAGE = 50;
/** For a client a parcel on its way back is a problem too. */
const PROBLEMS: ShipmentStatus[] = [...PROBLEM_STATUSES, "RETURNING"];
const tabWhere = (tab: string): Prisma.ShipmentWhereInput => (tab === "PROBLEMS" ? { status: { in: PROBLEMS } } : statusWhere(tab));

/** A client's own orders. */
export default async function PortalPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const { client } = await requireClient();
  const sp = await searchParams;
  const t = await getTranslations("portal");
  const ts = await getTranslations("shipments");
  const tr = await getTranslations("reason");
  const locale = await getLocale();

  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  // A search looks through every order, until a tab is picked.
  const tab = TABS.find((x) => x === sp.status) ?? (q ? "ALL" : "ACTIVE");
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  // The shop's own id counts too, for orders whose shop sent no number of its own.
  const found: Prisma.ShipmentWhereInput = q
    ? { OR: [await shipmentWhere({ q, status: "ALL", client: client.id }), { clientId: client.id, externalRef: { contains: q, mode: "insensitive" } }] }
    : { clientId: client.id };
  const where = { AND: [found, tabWhere(tab)] };
  const [counts, rows] = await Promise.all([
    Promise.all(TABS.map((x) => db.shipment.count({ where: { AND: [found, tabWhere(x)] } }))),
    db.shipment.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE }),
  ]);
  const fees = await chargedFees(rows);
  const total = counts[TABS.indexOf(tab)]!;
  const pages = Math.ceil(total / PAGE);
  const href = (over: Record<string, string>) => `/portal?${new URLSearchParams({ ...(q && { q }), status: tab, ...over })}`;

  const orders = rows.map((s) => ({
    ...s,
    href: `/portal/orders/${s.id}`,
    address: [s.recipientLocality, s.recipientAddress].filter(Boolean).join(", "),
    day: s.deliveredAt ? fmtDate(s.deliveredAt, locale) : s.desiredDate ? fmtDayShort(s.desiredDate, locale) : null,
    fee: s.zoneId || s.feeOverridden ? formatMDL(fees.get(s.id)!) : null,
    /** The order's number in the client's own shop. */
    shopNo: s.externalNumber ?? s.externalRef,
  }));
  const empty = q ? (
    <EmptyState icon={SearchX} title={t("noResults", { q })} hint={tab === "ALL" ? t("noResultsHint") : undefined} />
  ) : (
    <EmptyState icon={PackageSearch} title={t("emptyTitle")} hint={t("emptyHint")} action={<LinkButton href="/portal/new">{t("nav.new")}</LinkButton>} />
  );

  return (
    <>
      <PageHeader title={t("nav.orders")} subtitle={t("count", { count: total })} />

      <StatusTabs
        label={ts("status")}
        tabs={TABS.map((x, i) => ({ key: x, href: href({ status: x }), label: t(`tab.${x}`), count: counts[i]!, on: x === tab, alert: x === "PROBLEMS" && counts[i]! > 0 }))}
      />

      <FilterBar action="/portal" className="mb-4">
        <label className="relative block w-full sm:w-80">
          <span className="sr-only">{t("search")}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input type="search" name="q" defaultValue={q} placeholder={t("search")} enterKeyHint="search" autoComplete="off" className="w-full pl-9" />
        </label>
      </FilterBar>

      <ul className="pt-list">
        {orders.map((s) => (
          <li key={s.id}>
            <Link href={s.href} className="pt-item">
              <div>
                <div className="truncate font-semibold text-slate-900">{s.recipientName || <span className="font-normal text-slate-500">{ts("dataRemoved")}</span>}</div>
                <div className="truncate text-[13px] text-slate-500">{s.address}</div>
                <div className="mt-1.5"><StatusBadge status={s.status} /></div>
                {s.statusReason && <div className="mt-1 text-xs text-slate-500">{tr(s.statusReason)}</div>}
              </div>
              <div>
                <div className={s.codAmount ? "font-semibold tabular-nums text-slate-900" : "text-slate-400"}>{s.codAmount ? formatMDL(s.codAmount) : "—"}</div>
                <div className="mt-1.5"><Tracking className="!text-xs text-slate-500">{s.trackingNo}</Tracking></div>
                {s.shopNo && <div className="text-xs text-slate-500">{t("shopOrder", { ref: s.shopNo })}</div>}
                {s.day && <div className="text-xs text-slate-500">{s.day}</div>}
              </div>
            </Link>
          </li>
        ))}
        {orders.length === 0 && <li>{empty}</li>}
      </ul>

      <Table className="hidden md:block">
        <thead>
          <tr>
            <Th>{t("order")}</Th><Th>{ts("recipient")}</Th><Th>{ts("desiredDate")}</Th><Th className="text-right">{ts("codAmount")}</Th><Th className="text-right">{ts("fee")}</Th><Th>{ts("status")}</Th>
          </tr>
        </thead>
        <tbody>
          {orders.map((s) => (
            <RowLink key={s.id} href={s.href} className="cursor-pointer transition-colors duration-100 hover:bg-slate-50">
              <Td>
                <Link href={s.href} className="text-brand-700 hover:text-brand-900 hover:underline"><Tracking>{s.trackingNo}</Tracking></Link>
                <div className="mt-0.5 whitespace-nowrap text-xs text-slate-500">{fmtDate(s.createdAt, locale)}</div>
                {s.shopNo && <div className="whitespace-nowrap text-xs text-slate-500">{t("shopOrder", { ref: s.shopNo })}</div>}
              </Td>
              <Td>
                <div className="font-semibold text-slate-900">{s.recipientName || <span className="font-normal text-slate-500">{ts("dataRemoved")}</span>}</div>
                <div className="whitespace-nowrap text-xs text-slate-600">{s.recipientPhone}</div>
                <div className="max-w-[22rem] truncate text-xs text-slate-500" title={s.address}>{s.address}</div>
              </Td>
              <Td className={cx("whitespace-nowrap", s.day ? "text-slate-700" : "text-slate-400")}>{s.day ?? "—"}</Td>
              <Td className={cx("whitespace-nowrap text-right", s.codAmount ? "font-semibold text-slate-900" : "text-slate-400")}>{s.codAmount ? formatMDL(s.codAmount) : "—"}</Td>
              <Td className="whitespace-nowrap text-right text-slate-600">{s.fee ?? t("feeLater")}</Td>
              <Td><StatusBadge status={s.status} />{s.statusReason && <div className="mt-1 text-xs text-slate-500">{tr(s.statusReason)}</div>}</Td>
            </RowLink>
          ))}
          {orders.length === 0 && <tr><Td colSpan={6}>{empty}</Td></tr>}
        </tbody>
      </Table>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          {page > 1 && <LinkButton variant="secondary" size="sm" href={href({ page: String(page - 1) })} aria-label={ts("prevPage")}><ChevronLeft className="h-4 w-4" aria-hidden /></LinkButton>}
          <span className="px-1 font-medium tabular-nums text-slate-600">{page} / {pages}</span>
          {page < pages && <LinkButton variant="secondary" size="sm" href={href({ page: String(page + 1) })} aria-label={ts("nextPage")}><ChevronRight className="h-4 w-4" aria-hidden /></LinkButton>}
        </div>
      )}
    </>
  );
}
