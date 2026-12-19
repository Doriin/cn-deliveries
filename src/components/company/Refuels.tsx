import type { Refuel } from "@prisma/client";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Trash2 } from "lucide-react";
import { saveRefuel } from "@/app/actions/company";
import { ConfirmSubmit } from "@/app/(office)/shipments/[id]/ConfirmSubmit";
import { SubmitButton } from "@/components/SubmitButton";
import { formatLiters, refuelMonths } from "@/lib/company";
import { fmtDate, fmtMonth, todayMD } from "@/lib/dates";
import { baniToInput, formatMDL } from "@/lib/money";
import { AddForm, AddSection, EditRow } from "./AddSection";
import { RefuelFields } from "./RefuelFields";

type Row = Refuel & { driver: { id: string; name: string } | null };

/** A vehicle's refuels by month: when, how much, who, and the receipt. `more`: the address that shows the older ones too. */
export async function Refuels({ vehicleId, driverId, rows, drivers, more }: { vehicleId: string; driverId: string | null; rows: Row[]; drivers: { id: string; name: string }[]; more: string | null }) {
  const t = await getTranslations("company");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const today = todayMD();
  return (
    <AddSection
      title={t("refuels")}
      add={t("refuelAdd")}
      cancel={t("cancel")}
      form={
        <AddForm action={saveRefuel} className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="vehicleId" value={vehicleId} />
          <RefuelFields today={today} drivers={drivers} refuel={{ day: today, liters: "", amount: "", driverId }} />
          <div className="flex items-end justify-end"><SubmitButton>{tc("save")}</SubmitButton></div>
        </AddForm>
      }
    >
      {rows.length === 0 ? <p className="px-5 py-6 text-sm text-slate-500">{t("refuelEmpty")}</p> : refuelMonths(rows).map((m) => (
        <div key={m.month} className="border-b border-slate-100 last:border-b-0">
          <div className="flex items-baseline justify-between gap-4 bg-slate-50/70 px-5 py-2 text-[13px]">
            <span className="font-medium text-slate-700 first-letter:uppercase">{fmtMonth(m.month, locale)}</span>
            <span className="tabular-nums text-slate-600">{formatLiters(m.milliliters, locale)} · {formatMDL(m.amount)}</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {m.rows.map((r) => {
              const receipt = r.photoPath && `/api/files/${r.photoPath}`;
              const who = drivers.some((d) => d.id === r.driverId) || !r.driver ? drivers : [...drivers, r.driver];
              return (
                <li key={r.id} className="px-5 py-2">
                  <EditRow
                    change={t("change")}
                    cancel={t("cancel")}
                    form={
                      <AddForm action={saveRefuel} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <input type="hidden" name="id" value={r.id} />
                        <RefuelFields today={today} drivers={who} receipt={!!receipt} refuel={{ day: todayMD(r.filledAt), liters: String(r.milliliters / 1000).replace(".", ","), amount: baniToInput(r.amount), driverId: r.driverId }} />
                        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
                          <SubmitButton variant="secondary" size="sm" name="op" value="save">{tc("save")}</SubmitButton>
                          <ConfirmSubmit variant="ghost" size="sm" name="op" value="delete" formNoValidate message={t("refuelDeleteConfirm")} className="text-red-700"><Trash2 className="h-3.5 w-3.5" aria-hidden />{t("delete")}</ConfirmSubmit>
                        </div>
                      </AddForm>
                    }
                  >
                    {receipt ? (
                      <a href={receipt} target="_blank" rel="noreferrer" title={t("receipt")} className="shrink-0 overflow-hidden rounded-md ring-1 ring-slate-200 transition-shadow duration-150 hover:shadow-raised">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={receipt} alt={t("receipt")} loading="lazy" className="h-11 w-11 object-cover" />
                      </a>
                    ) : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-slate-100 px-1.5 text-center text-[11px] leading-tight text-slate-500">{t("noReceipt")}</span>}
                    <div className="min-w-0 flex-1 basis-[4.75rem] sm:basis-0">
                      <div className="tabular-nums text-slate-900">{fmtDate(r.filledAt, locale)}</div>
                      <div className="truncate text-[13px] text-slate-500">{r.driver?.name}</div>
                    </div>
                    <span className="whitespace-nowrap text-right tabular-nums text-slate-700 sm:w-20">{formatLiters(r.milliliters, locale)}</span>
                    <span className="whitespace-nowrap text-right font-medium tabular-nums text-slate-900 sm:w-28">{formatMDL(r.amount, { fixed: true })}</span>
                  </EditRow>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {more && <Link href={more} scroll={false} className="block border-t border-slate-100 px-5 py-3 text-sm font-medium text-brand-700 hover:underline">{t("refuelMore")}</Link>}
    </AddSection>
  );
}
