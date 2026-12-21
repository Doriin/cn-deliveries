"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, ChevronDown, Search } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Tracking } from "@/components/ui";
import { confirmBankAction } from "@/app/actions/accounts";
import { foldText } from "@/lib/text";
import { formatMDL } from "@/lib/money";

export type BankCheck = { id: string; day: string; dayLabel: string; time: string; amount: number; method: "CARD" | "TRANSFER"; trackingNo: string; shipmentId: string; client: string; courier: string | null };

const DAYS = 6;
const money = (bani: number) => formatMDL(bani, { fixed: true });
const sum = (rows: BankCheck[]) => rows.reduce((a, r) => a + r.amount, 0);

/** A tick for several payments at once; a dash when only some of them are ticked. */
function Tick({ label, rows, picked, onToggle }: { label: string; rows: BankCheck[]; picked: Set<string>; onToggle: (ids: string[], on: boolean) => void }) {
  const n = rows.filter((r) => picked.has(r.id)).length;
  return (
    <input type="checkbox" aria-label={label} checked={n === rows.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < rows.length; }}
      onChange={() => onToggle(rows.map((r) => r.id), n < rows.length)} />
  );
}

/**
 * Card and transfer payments not yet seen in the bank. They stand by day, with the day's card and transfer totals, the way a
 * bank statement shows them: a whole day is ticked at once, or one payment found by its amount.
 */
export function BankChecks({ rows }: { rows: BankCheck[] }) {
  const t = useTranslations("cod");
  const tc = useTranslations("common");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [method, setMethod] = useState<"" | BankCheck["method"]>("");
  const [q, setQ] = useState("");
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(DAYS);

  const words = foldText(q).split(" ").filter(Boolean);
  const days = useMemo(() => {
    const found = rows.filter((r) => {
      if (method && r.method !== method) return false;
      // "1120" and "1.120" both find 1.120,00 MDL.
      const text = `${foldText(`${r.trackingNo} ${r.client} ${r.courier ?? ""} ${money(r.amount)}`)} ${money(r.amount).replace(/\./g, "")}`;
      return words.every((w) => text.includes(w));
    });
    const map = new Map<string, BankCheck[]>();
    for (const r of found) map.set(r.day, [...(map.get(r.day) ?? []), r]);
    return [...map.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, method, q]);

  const toggle = (ids: string[], on: boolean) => setPicked((p) => {
    const next = new Set(p);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  });
  const fold = (day: string) => setOpened((p) => {
    const next = new Set(p);
    if (!next.delete(day)) next.add(day);
    return next;
  });
  // A payment confirmed by someone else meanwhile is no longer here to be ticked.
  const chosen = rows.filter((r) => picked.has(r.id));
  const shown = words.length ? days : days.slice(0, limit);

  return (
    <ActionForm action={confirmBankAction} onSuccess={() => setPicked(new Set())} className="bk">
      {chosen.map((r) => <input key={r.id} type="hidden" name="ids" value={r.id} />)}
      <div className="bk-bar">
        <label className="bk-find">
          <Search aria-hidden />
          <input type="search" className="ui-field" value={q} placeholder={t("bankFind")} aria-label={t("bankFind")} autoComplete="off"
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
        </label>
        <div className="ui-seg" role="group" aria-label={t("method")}>
          {(["", "CARD", "TRANSFER"] as const).map((m) => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{m ? tc(`method.${m}`) : t("bankBoth")}</button>)}
        </div>
      </div>
      {days.length === 0 && <p className="bk-none">{t("bankNone")}</p>}
      <ul>
        {shown.map((list) => {
          const { day, dayLabel } = list[0]!;
          const open = words.length > 0 || opened.has(day);
          const by = (["CARD", "TRANSFER"] as const).map((m) => ({ m, total: sum(list.filter((r) => r.method === m)) })).filter((x) => x.total > 0);
          return (
            <li key={day}>
              <div className="bk-day">
                <Tick label={t("bankDay", { day: dayLabel })} rows={list} picked={picked} onToggle={toggle} />
                <button type="button" aria-expanded={open} onClick={() => fold(day)}>
                  <b>{dayLabel}</b>
                  <span>{t("statPaymentsHint", { count: list.length })}</span>
                  <span className="by">{by.length > 1 && by.map((x) => <span key={x.m}>{tc(`method.${x.m}`)} {money(x.total)}</span>)}</span>
                  <em>{money(sum(list))}</em>
                  <ChevronDown aria-hidden />
                </button>
              </div>
              {open && (
                <ul className="bk-rows">
                  {list.map((r) => (
                    <li key={r.id}>
                      <label>
                        <input type="checkbox" checked={picked.has(r.id)} onChange={(e) => toggle([r.id], e.target.checked)} aria-label={`${r.trackingNo}, ${money(r.amount)}`} />
                        <span className="time">{r.time}</span>
                        <span className="what"><b>{r.client}</b><Link href={`/shipments/${r.shipmentId}`}><Tracking>{r.trackingNo}</Tracking></Link>{r.courier && <span>{r.courier}</span>}</span>
                        <span className="how">{tc(`method.${r.method}`)}</span>
                        <em>{money(r.amount)}</em>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length < days.length && <button type="button" className="hm-more bk-more" onClick={() => setLimit((n) => n + 14)}>{t("bankMore", { count: days.length - shown.length })}</button>}
      {chosen.length > 0 && (
        <div className="bk-foot">
          <span>{t("bankChecked", { count: chosen.length, amount: money(sum(chosen)) })}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setPicked(new Set())}>{t("bankClear")}</button>
          <SubmitButton variant="success"><CheckCircle2 className="h-4 w-4" aria-hidden />{t("bankConfirm")}</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}
