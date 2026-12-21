import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Download, PackageSearch, Search, X } from "lucide-react";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { Combobox } from "@/components/Combobox";
import { StatusTabs } from "@/components/StatusTabs";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState, Input, LinkButton, btnClass, PageHeader, Select, Table, Td, Th, Tracking, colMDL, cx } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { bulkAction } from "@/app/actions/shipments";
import { chargedFees } from "@/lib/clientAccounts";
import { STATUSES } from "@/lib/status";
import { formatKg } from "@/lib/money";
import { addDays, fmtDate, fmtDayShort, todayMD } from "@/lib/dates";
import { dateInput } from "@/lib/form";
import { lateness } from "@/lib/late";
import { shipmentWhere, statusWhere, TABS, type ShipmentFilters } from "@/lib/shipmentFilters";
import { BulkBar, SelectAll } from "./BulkBar";
import { FilterBar } from "./FilterBar";
import { RowLink } from "./RowLink";
import { LIST_COOKIE, savedQuery } from "./listMemory";
import { RememberList } from "./RememberList";

type SP = ShipmentFilters;
const PAGE = 100;

export default async function ShipmentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser(OFFICE_ROLES);
  const sp = await searchParams;
  // Opened from the menu: back to the tab and filters used last.
  if (Object.keys(sp).length === 0) {
    const saved = savedQuery((await cookies()).get(LIST_COOKIE)?.value);
    if (saved) redirect(`/shipments?${saved}`);
  }
  const t = await getTranslations("shipments");
  const ts = await getTranslations("status");
  const tr = await getTranslations("reason");
  const locale = await getLocale();
  const today = todayMD();
  const tomorrow = addDays(today, 1);
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const w = await shipmentWhere(sp);
  const current = sp.status || "ACTIVE";
  // Tab counts respect the other filters (client, courier, search, dates) but not the status.
  const base = await shipmentWhere({ ...sp, status: "ALL" });
  const tabCounts = await Promise.all(TABS.map((tab) => db.shipment.count({ where: { AND: [base, statusWhere(tab)] } })));
  const [rows, total, clients, couriers] = await Promise.all([
    db.shipment.findMany({
      where: w,
      orderBy: { createdAt: "desc" },
      take: PAGE,
      skip: (page - 1) * PAGE,
      include: { client: { select: { name: true } }, courier: { select: { name: true } }, zone: { select: { nameRo: true } }, events: { where: { undoneAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
    }),
    db.shipment.count({ where: w }),
    db.client.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.user.findMany({ where: { role: "COURIER", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const fees = await chargedFees(rows);
  const clean = Object.fromEntries(Object.entries(sp).filter(([, v]) => typeof v === "string" && v)) as Record<string, string>;
  const qs = (over: Record<string, string>) => "?" + new URLSearchParams({ ...clean, ...over }).toString();
  const listQuery = new URLSearchParams(clean).toString();
  const exportQs = new URLSearchParams(Object.entries(clean).filter(([k]) => k !== "page")).toString();
  /** A single status picked from the menu, not one of the tabs. */
  const oneStatus = !(TABS as readonly string[]).includes(current);
  const filtered = oneStatus || !!(sp.q || sp.client || sp.courier || sp.from || sp.to);
  const pages = Math.ceil(total / PAGE);

  return (
    <>
      <RememberList query={listQuery} />
      <PageHeader
        title={t("title")}
        subtitle={t("count", { count: total })}
        actions={<LinkButton variant="secondary" href={`/api/export/shipments?${exportQs}`} prefetch={false}><Download className="h-4 w-4" aria-hidden /> {t("export")}</LinkButton>}
      />

      <StatusTabs
        label={t("status")}
        tabs={TABS.map((tab, i) => ({ key: tab, href: qs({ status: tab, page: "1" }), label: t(`tab.${tab}`), count: tabCounts[i]!, on: current === tab, alert: tab === "PROBLEMS" || tab === "LATE" }))}
      />

      <FilterBar
        action="/shipments"
        className="no-print mb-4 flex flex-wrap items-center gap-2"
        more={{
          label: t("filters"),
          count: [oneStatus, sp.client, sp.courier, sp.from, sp.to].filter(Boolean).length,
          fields: (
            <>
              <Combobox name="client" key={sp.client ?? ""} defaultValue={sp.client ?? ""} aria-label={t("client")} className="ls-w" options={[{ value: "", label: t("allClients") }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} />
              <Select name="courier" defaultValue={sp.courier ?? ""} aria-label={t("courier")} className="flex-none ls-w">
                <option value="">{t("allCouriers")}</option>
                <option value="none">{t("noCourier")}</option>
                {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              {/* The statuses without a tab of their own; the first option keeps the tab. */}
              <Select name="status" defaultValue={current} key={current} aria-label={t("status")} className="flex-none ls-w">
                <option value={oneStatus ? "ACTIVE" : current}>{t("anyStatus")}</option>
                {STATUSES.filter((x) => !(TABS as readonly string[]).includes(x)).map((x) => <option key={x} value={x}>{ts(x)}</option>)}
              </Select>
              <span className="ls-dates">
                <DateInput name="from" key={`f${sp.from ?? ""}`} defaultValue={sp.from} max={sp.to || undefined} aria-label={t("createdFrom")} title={t("createdFrom")} placeholder={t("createdFrom")} />
                <span aria-hidden>–</span>
                <DateInput name="to" key={`t${sp.to ?? ""}`} defaultValue={sp.to} min={sp.from || undefined} aria-label={t("createdTo")} title={t("createdTo")} placeholder={t("createdTo")} />
              </span>
              {filtered && (
                <Link href={`?status=${oneStatus ? "ACTIVE" : current}`} className={cx(btnClass("ghost"), "ls-clear")}>
                  <X className="h-4 w-4" aria-hidden /> {t("clearFilters")}
                </Link>
              )}
            </>
          ),
        }}
      >
        <label className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
          <span className="sr-only">{t("search")}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input type="search" name="q" defaultValue={sp.q} placeholder={t("search")} enterKeyHint="search" autoComplete="off" className="w-full pl-9" />
        </label>
      </FilterBar>

      {/* A new tab, filter or page starts with nothing ticked. */}
      <ActionForm key={listQuery} action={bulkAction}>
        <Table className="ui-table-sticky ls-table">
          <thead>
            <tr>
              <Th className="w-10 pr-0"><SelectAll label={t("selectAll")} /></Th>
              <Th>{t("tracking")}</Th>
              <Th>{t("recipient")}</Th>
              <Th className="hidden lg:table-cell">{t("client")}</Th>
              <Th className="hidden 2xl:table-cell">{t("zone")}</Th>
              <Th className="hidden text-right 2xl:table-cell">{t("weightKg")}</Th>
              <Th className="text-right">{t("codAmount")}</Th>
              <Th className="hidden whitespace-nowrap text-right xl:table-cell">{t("fee")}</Th>
              <Th className="hidden lg:table-cell">{t("courier")}</Th>
              <Th>{t("status")}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const address = [s.recipientLocality, s.recipientAddress].filter(Boolean).join(", ");
              const deliveryDate = dateInput(s.desiredDate);
              const late = lateness({ status: s.status, desiredDate: s.desiredDate, since: s.events[0]?.createdAt ?? s.updatedAt }, today);
              const lateNote = late && (late.kind === "road" ? t("lateRoad", { days: late.days }) : t("lateBy", { days: late.days }));
              const deliveryLabel = s.desiredDate && fmtDayShort(s.desiredDate, locale);
              return (
                <RowLink key={s.id} href={`/shipments/${s.id}`} className="cursor-pointer transition-colors duration-100 hover:bg-slate-50 has-[input:checked]:bg-brand-50/70">
                  <Td className="ls-tick pr-0"><input type="checkbox" name="ids" value={s.id} aria-label={s.trackingNo} /></Td>
                  <Td className="ls-no">
                    <Link href={`/shipments/${s.id}`} className="text-brand-700 hover:text-brand-900 hover:underline"><Tracking>{s.trackingNo}</Tracking></Link>
                    <div className="mt-0.5 whitespace-nowrap text-xs text-slate-500">{fmtDate(s.createdAt, locale)}{s.source === "SHEET" ? " · Sheets" : s.source === "PORTAL" ? " · Portal" : s.source === "SHOP" ? ` · ${t("fromShop")}${s.externalNumber ? ` ${s.externalNumber}` : ""}` : ""}</div>
                  </Td>
                  <Td className="ls-who">
                    <div className="font-semibold text-slate-900">{s.recipientName || <span className="font-normal text-slate-500">{t("dataRemoved")}</span>}</div>
                    <div className="max-w-[12rem] truncate text-xs text-slate-700 lg:hidden">{s.client.name}</div>
                    <div className="whitespace-nowrap text-xs text-slate-600">{s.recipientPhone}</div>
                    <div className="max-w-[12rem] truncate text-xs text-slate-600 lg:max-w-[16rem]" title={address}>{address}</div>
                    {!s.zone && <div className="mt-0.5 text-xs font-semibold text-red-600 2xl:hidden">{t("noZone")}</div>}
                  </Td>
                  <Td className="hidden max-w-[10rem] truncate text-slate-700 lg:table-cell">{s.client.name}</Td>
                  <Td className="hidden text-[13px] text-slate-600 2xl:table-cell">{s.zone?.nameRo ?? <span className="font-semibold text-red-600">{t("noZone")}</span>}</Td>
                  <Td className="hidden whitespace-nowrap text-right text-[13px] text-slate-600 2xl:table-cell">{s.weightGrams ? formatKg(s.weightGrams) : "—"}</Td>
                  <Td className={cx("ls-cod whitespace-nowrap text-right", s.codAmount ? "font-semibold text-slate-900" : "text-slate-400")}>{colMDL(s.codAmount)}</Td>
                  <Td className="hidden whitespace-nowrap text-right text-slate-600 xl:table-cell">{colMDL(fees.get(s.id)!)}</Td>
                  <Td className={cx("hidden text-[13px] lg:table-cell", s.courier ? "text-slate-700" : "text-slate-400")}>
                    {s.courier?.name ?? "—"}
                    {deliveryLabel && (
                      <time dateTime={deliveryDate} title={deliveryLabel} className="mt-0.5 block whitespace-nowrap text-xs text-slate-600">
                        {deliveryDate === today ? t("today") : deliveryDate === tomorrow ? t("tomorrow") : deliveryLabel}
                      </time>
                    )}
                  </Td>
                  <Td className="ls-status">
                    <StatusBadge status={s.status} />
                    {lateNote && <div className="mt-1 whitespace-nowrap text-xs font-semibold text-red-700">{lateNote}</div>}
                    {s.statusReason && <div className="mt-1 text-xs text-slate-600">{tr(s.statusReason)}</div>}
                    {/* Below 1024px the courier has no column of its own. */}
                    {s.courier && <div className="mt-1 text-xs text-slate-600 lg:hidden">{s.courier.name}</div>}
                  </Td>
                </RowLink>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <Td colSpan={10}>
                  <EmptyState icon={PackageSearch} title={t("emptyTitle")} hint={t("emptyHint")} action={<LinkButton href="/shipments/new">{t("new")}</LinkButton>} />
                </Td>
              </tr>
            )}
          </tbody>
        </Table>
        <BulkBar couriers={couriers} today={today} />
      </ActionForm>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          {page > 1 && <LinkButton variant="secondary" size="sm" href={qs({ page: String(page - 1) })} aria-label={t("prevPage")}><ChevronLeft className="h-4 w-4" aria-hidden /></LinkButton>}
          <span className="px-1 font-medium tabular-nums text-slate-600">{page} / {pages}</span>
          {page < pages && <LinkButton variant="secondary" size="sm" href={qs({ page: String(page + 1) })} aria-label={t("nextPage")}><ChevronRight className="h-4 w-4" aria-hidden /></LinkButton>}
        </div>
      )}
    </>
  );
}
