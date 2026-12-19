import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Building2, Plus } from "lucide-react";
import { loadAccounts } from "@/lib/clientAccounts";
import { db } from "@/lib/db";
import { formatMDL } from "@/lib/money";
import { Badge, Card, EmptyState, LinkButton, PageHeader, Table, Td, Th, cx } from "@/components/ui";
import { RowLink } from "../shipments/RowLink";

const NONE = <span className="text-slate-400">—</span>;

export default async function ClientsPage() {
  await requireUser(OFFICE_ROLES);
  const t = await getTranslations("clients");
  const tc = await getTranslations("common");
  const [clients, accounts] = await Promise.all([
    db.client.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { shipments: true } } } }),
    loadAccounts(),
  ]);
  const balances = new Map(accounts.map((a) => [a.client.id, a.balance]));
  const add = <LinkButton href="/clients/new"><Plus className="h-4 w-4" aria-hidden />{t("new")}</LinkButton>;
  return (
    <>
      <PageHeader title={t("title")} subtitle={clients.length > 0 ? t("count", { count: clients.length }) : undefined} actions={clients.length > 0 && add} />
      {clients.length === 0 ? (
        <Card><EmptyState icon={Building2} title={t("empty")} hint={t("emptyHint")} action={add} /></Card>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{t("name")}</Th><Th>{t("phone")}</Th><Th className="hidden lg:table-cell">{t("feeMode")}</Th><Th className="hidden lg:table-cell">{t("sheet")}</Th>
              <Th className="text-right">{t("shipments")}</Th><Th className="text-right">{t("owed")}</Th>
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <RowLink key={c.id} href={`/clients/${c.id}`} className="cursor-pointer transition-colors duration-150 hover:bg-slate-50">
                <Td>
                  <div className="flex items-center gap-2">
                    <Link className={cx("font-semibold hover:underline", c.active ? "text-slate-900" : "text-slate-600")} href={`/clients/${c.id}`}>{c.name}</Link>
                    {!c.active && <Badge className="bg-slate-100 text-slate-600">{t("inactive")}</Badge>}
                  </div>
                  {c.contactName && <div className="mt-0.5 text-[13px] text-slate-600">{c.contactName}</div>}
                </Td>
                <Td className="whitespace-nowrap tabular-nums text-slate-700">{c.phone ?? NONE}</Td>
                <Td className="hidden text-slate-700 lg:table-cell">{tc(`feeMode.${c.feeMode}`)}</Td>
                <Td className="hidden lg:table-cell">
                  {c.sheetSyncEnabled ? (
                    <Badge className="bg-emerald-50 text-emerald-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />{t("syncOn")}</Badge>
                  ) : c.sheetId ? (
                    <Badge className="bg-slate-100 text-slate-600"><span className="h-1.5 w-1.5 rounded-full bg-slate-400" aria-hidden />{t("syncOff")}</Badge>
                  ) : (
                    NONE
                  )}
                </Td>
                <Td className="text-right">
                  <Link href={`/shipments?client=${c.id}&status=ALL`} className="font-medium tabular-nums text-brand-700 hover:underline">{c._count.shipments}</Link>
                </Td>
                <Td className="whitespace-nowrap text-right">
                  <Link href={`/clients/${c.id}/account`} className="font-medium tabular-nums text-brand-700 hover:underline">{balances.get(c.id) ? formatMDL(balances.get(c.id)!, { fixed: true }) : "—"}</Link>
                </Td>
              </RowLink>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
