"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Table, Td, Th, Tracking, cx } from "@/components/ui";
import { formatMDL } from "@/lib/money";

/** An order that was closed or a payment, amounts in bani. */
export type StatementRow = {
  id: string;
  at: string;
  title: string;
  detail: string;
  change: number;
  balance: number;
  /** A payment that was cancelled later. */
  cancelled?: boolean;
  /** The signature of who took the cash: the stored file. */
  signature?: string | null;
  order?: { href: string; returned: boolean; collected: number; /** Before the volume price. */ listFee: number; fee: number; commission: number; invoice: number };
};

type Props = {
  /** Newest first. */
  rows: StatementRow[];
  month: string;
  opening: number;
  /** `moves`: payments both ways, compensations and corrections, signed. */
  total: { collected: number; deliveryFees: number; commission: number; moves: number; closing: number };
};

const NUM = "whitespace-nowrap text-right tabular-nums";
const NONE = <span className="text-slate-300">—</span>;
const STRUCK = "line-through opacity-60";
const signed = (bani: number) => `${bani < 0 ? "−" : "+"}${formatMDL(Math.abs(bani))}`;
/** A fee taken from the balance has a minus; one that goes on the invoice does not. */
const fee = (value: number, invoice: number) => (value ? `${invoice > 0 ? "" : "−"}${formatMDL(value)}` : NONE);

/** The month's orders and payments: a list on phones, a table from tablets up. Drawn in the browser, so that a long month stays a light page. */
export function Statement({ rows, month, opening, total }: Props) {
  const ta = useTranslations("account");
  const empty = ta("empty", { month });
  const signature = (l: StatementRow) => l.signature && <a href={`/api/files/${l.signature}`} target="_blank" rel="noreferrer" className="whitespace-nowrap text-brand-700 hover:underline">{ta("seeSignature")}</a>;

  return (
    <div className="mt-6">
      <ul className="pt-list">
        {rows.map((l) => {
          const line = (
            <>
              <div>
                <div className={cx("truncate font-semibold text-slate-900", l.cancelled && STRUCK)}>{l.order ? l.detail : l.title}</div>
                <div className="flex min-w-0 items-center gap-2 text-[13px] text-slate-500">
                  <span className="truncate">{l.order ? <Tracking className="!text-xs">{l.title}</Tracking> : l.detail}</span>
                  {l.order?.returned && <Badge className="shrink-0 bg-stone-100 text-stone-700">{ta("returned")}</Badge>}
                </div>
                <div className="text-xs text-slate-500">{l.at}{l.signature && " · "}{signature(l)}</div>
              </div>
              <div>
                {l.change !== 0 && <div className={cx("font-semibold tabular-nums text-slate-900", l.cancelled && STRUCK)}>{signed(l.change)}</div>}
                {l.order && l.order.invoice > 0 && <div className="text-xs text-slate-500">{ta("onInvoice")}: {formatMDL(l.order.invoice)}</div>}
                <div className="text-xs tabular-nums text-slate-500">{ta("balance")}: {formatMDL(l.balance)}</div>
              </div>
            </>
          );
          return <li key={l.id}>{l.order ? <Link href={l.order.href} prefetch={false} className="pt-item">{line}</Link> : <div className="pt-item">{line}</div>}</li>;
        })}
        {rows.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">{empty}</li>}
        <li className="pt-item text-sm text-slate-500"><span>{ta("opening")}</span><span className="tabular-nums">{formatMDL(opening)}</span></li>
      </ul>

      <Table className="hidden md:block">
        <thead>
          <tr>
            <Th>{ta("date")}</Th><Th>{ta("entry")}</Th><Th className="text-right">{ta("collected")}</Th><Th className="text-right">{ta("deliveryFee")}</Th>
            <Th className="text-right">{ta("commission")}</Th><Th className="text-right">{ta("moves")}</Th><Th className="text-right">{ta("balance")}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><Td colSpan={7} className="py-8 text-center text-slate-500">{empty}</Td></tr>}
          {rows.map((l) => (
            <tr key={l.id}>
              <Td className="whitespace-nowrap text-[13px] tabular-nums text-slate-600">{l.at}</Td>
              <Td>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {l.order ? <Link href={l.order.href} prefetch={false} className="text-brand-700 hover:underline"><Tracking>{l.title}</Tracking></Link> : <span className={cx("font-medium text-slate-900", l.cancelled && STRUCK)}>{l.title}</span>}
                  {l.order?.returned && <Badge className="bg-stone-100 text-stone-700">{ta("returned")}</Badge>}
                  {l.order && l.order.invoice > 0 && <Badge className="bg-brand-50 text-brand-800">{ta("onInvoice")}</Badge>}
                </div>
                <div className="text-[13px] text-slate-500">{l.detail}{l.signature && " · "}{signature(l)}</div>
              </Td>
              <Td className={NUM}>{l.order?.collected ? formatMDL(l.order.collected) : NONE}</Td>
              <Td className={cx(NUM, "text-slate-600")}>
                {l.order && l.order.listFee > l.order.fee && <s className="mr-1.5 text-slate-400">{formatMDL(l.order.listFee)}</s>}
                {l.order ? fee(l.order.fee, l.order.invoice) : NONE}
              </Td>
              <Td className={cx(NUM, "text-slate-600")}>{l.order ? fee(l.order.commission, l.order.invoice) : NONE}</Td>
              <Td className={cx(NUM, "font-medium text-slate-900", l.cancelled && STRUCK)}>{l.order ? NONE : signed(l.change)}</Td>
              <Td className={cx(NUM, "font-semibold text-slate-900")}>{formatMDL(l.balance)}</Td>
            </tr>
          ))}
          <tr>
            <Td colSpan={6} className="text-slate-500">{ta("opening")}</Td>
            <Td className={cx(NUM, "text-slate-500")}>{formatMDL(opening)}</Td>
          </tr>
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-200 bg-slate-50/70 font-semibold">
            <Td colSpan={2}>{ta("total", { month })}</Td>
            <Td className={NUM}>{formatMDL(total.collected)}</Td>
            <Td className={NUM}>{formatMDL(total.deliveryFees)}</Td>
            <Td className={NUM}>{formatMDL(total.commission)}</Td>
            <Td className={NUM}>{total.moves ? signed(total.moves) : NONE}</Td>
            <Td className={NUM}>{formatMDL(total.closing)}</Td>
          </tr>
        </tfoot>
      </Table>
    </div>
  );
}
