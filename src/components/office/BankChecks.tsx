"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Table, Td, Th, Tracking } from "@/components/ui";
import { confirmBankAction } from "@/app/actions/accounts";
import { formatMDL } from "@/lib/money";

export type BankCheck = { id: string; at: string; amount: number; method: "CARD" | "TRANSFER"; trackingNo: string; shipmentId: string; client: string; courier: string | null };

/** Card and transfer payments the office has not yet seen in the bank: tick the ones that arrived, then confirm them. */
export function BankChecks({ rows }: { rows: BankCheck[] }) {
  const t = useTranslations("cod");
  const tc = useTranslations("common");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const all = picked.size === rows.length;
  const total = rows.filter((r) => picked.has(r.id)).reduce((a, r) => a + r.amount, 0);
  const toggle = (id: string) => setPicked((p) => {
    const next = new Set(p);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <ActionForm action={confirmBankAction} onSuccess={() => setPicked(new Set())}>
      <Table>
        <thead>
          <tr>
            <Th className="w-10">
              <input type="checkbox" aria-label={t("bankAll")} checked={all} onChange={() => setPicked(all ? new Set() : new Set(rows.map((r) => r.id)))} className="h-4 w-4" />
            </Th>
            <Th>{t("bankAt")}</Th><Th>{t("shipment")}</Th><Th>{t("client")}</Th><Th>{t("courier")}</Th><Th>{t("method")}</Th><Th className="text-right">{t("amount")}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="cursor-pointer" onClick={(e) => (e.target as HTMLElement).closest("a, input") || toggle(r.id)}>
              <Td><input type="checkbox" name="ids" value={r.id} checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`${r.trackingNo} · ${formatMDL(r.amount)}`} className="h-4 w-4" /></Td>
              <Td className="whitespace-nowrap text-[13px] tabular-nums text-slate-600">{r.at}</Td>
              <Td><Link href={`/shipments/${r.shipmentId}`} className="hover:underline"><Tracking>{r.trackingNo}</Tracking></Link></Td>
              <Td>{r.client}</Td>
              <Td className="text-slate-600">{r.courier ?? "—"}</Td>
              <Td>{tc(`method.${r.method}`)}</Td>
              <Td className="text-right font-semibold tabular-nums">{formatMDL(r.amount, { fixed: true })}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
        {picked.size > 0 && <span className="text-sm text-slate-600">{t("bankChecked", { count: picked.size, amount: formatMDL(total, { fixed: true }) })}</span>}
        <SubmitButton variant="success" disabled={picked.size === 0}><CheckCircle2 className="h-4 w-4" aria-hidden />{t("bankConfirm")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
