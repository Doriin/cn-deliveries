import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { getLocale, getTranslations } from "next-intl/server";
import { ClipboardList, PackageOpen } from "lucide-react";
import { db } from "@/lib/db";
import { codDue, FINAL_STATUSES } from "@/lib/status";
import { calendarDate, fmtDate, isDay, todayMD } from "@/lib/dates";
import { formatMDL } from "@/lib/money";
import { arrangeStops, loadRouteOrders } from "@/lib/routeOrder";
import { saveRouteOrder } from "@/app/actions/routeOrder";
import { PrintButton } from "@/components/PrintButton";
import { AutoForm } from "@/components/office/AutoForm";
import { RouteRows } from "./RouteRows";
import { Card, EmptyState, Input, PageHeader, Select, Tracking, colMDL } from "@/components/ui";
import { DateInput } from "@/components/DateInput";
import { atSender, stopTask } from "./task";

// Printed small and in fixed columns, so about twice as many stops fit on an A4 sheet.
const TH = "border-b-2 border-slate-900 px-2 py-2 text-left text-xs font-bold text-slate-900 print:px-1 print:py-1 print:text-[10px]";
const TD = "border-b border-slate-300 px-2 py-2.5 align-top print:px-1 print:py-1";
/** Shown on screen from 1024px and always on paper. */
const WIDE = " hidden lg:table-cell print:table-cell";

export default async function ManifestPage({ searchParams }: { searchParams: Promise<{ courier?: string; date?: string }> }) {
  await requireUser(OFFICE_ROLES);
  const sp = await searchParams;
  const t = await getTranslations("manifest");
  const ts = await getTranslations("shipments");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const day = isDay(sp.date) ? sp.date : todayMD();
  const couriers = await db.user.findMany({ where: { role: "COURIER", active: true }, orderBy: { name: "asc" } });
  const courier = couriers.find((c) => c.id === sp.courier);
  const saved = courier && (await loadRouteOrders(day, courier.id)).get(courier.id);
  const parcels = courier
    ? await db.shipment.findMany({
        where: {
          courierId: courier.id,
          status: { notIn: FINAL_STATUSES },
          OR: [{ desiredDate: null }, { desiredDate: { lte: calendarDate(day) } }],
        },
        include: { client: { select: { name: true, address: true, phone: true } }, codPayments: { select: { amount: true } } },
      })
    : [];
  // The same order the courier sees in the app.
  const rows = arrangeStops(
    parcels.map((s) => {
      const task = stopTask(s.status);
      // Pickups and returns are met at the sender: their name, phone and address, as in the courier's app.
      const sender = atSender(task);
      return {
        ...s,
        task,
        name: sender ? s.senderName ?? s.client.name : s.recipientName,
        phone: sender ? s.senderPhone ?? s.client.phone : s.recipientPhone,
        backup: sender ? null : s.backupPhone,
        ask: sender ? null : s.recipientNote,
        address: sender ? s.senderAddress ?? s.client.address : s.recipientAddress,
        locality: sender ? null : s.recipientLocality,
        // Nothing is collected when picking up from the sender; the COD is taken later, at the recipient's door.
        cod: task === "taskPickup" ? 0 : codDue(s.status, s.codAmount, s.codPayments.reduce((a, p) => a + p.amount, 0)),
      };
    }),
    saved,
  );
  // What the courier collects on this route: nothing for pickups, paid, refused or returning parcels.
  const totalCod = rows.reduce((a, s) => a + s.cod, 0);
  const dayLabel = fmtDate(new Date(`${day}T12:00:00Z`), locale);
  return (
    <>
      <div className="no-print">
        <PageHeader title={t("title")} subtitle={t("subtitle")} actions={courier && rows.length > 0 && <PrintButton label={tc("print")} />} />
        <AutoForm className="mb-6 flex flex-wrap items-center gap-2">
          <Select name="courier" defaultValue={sp.courier ?? ""} className="w-60" aria-label={ts("courier")}>
            <option value="">{t("allCouriers")}</option>
            {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <DateInput name="date" defaultValue={day} className="w-44" aria-label={t("date")} title={t("date")} />
        </AutoForm>
      </div>

      {!courier ? (
        <Card className="no-print"><EmptyState icon={ClipboardList} title={t("chooseCourier")} hint={t("chooseHint")} /></Card>
      ) : rows.length === 0 ? (
        <Card className="no-print"><EmptyState icon={PackageOpen} title={t("noParcels")} hint={t("noParcelsHint")} /></Card>
      ) : (
        <>
        {rows.length > 1 && (
          <div className="no-print mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <p>{t("moveHint")}</p>
            {saved && (
              <form action={async () => { "use server"; await saveRouteOrder(courier.id, day, []); }}>
                <button className="font-medium underline underline-offset-4">{t("resetOrder")}</button>
              </form>
            )}
          </div>
        )}
        {/* The sheet is drawn in plain black on white so it prints the same on any office printer. */}
        <div className="rounded-[var(--d-r-box)] bg-white p-6 text-slate-900 shadow-card ring-1 ring-slate-900/5 sm:p-8 print:rounded-none print:p-0 print:shadow-none print:ring-0">
          <div className="mb-5 flex items-end justify-between gap-4 border-b-2 border-slate-900 pb-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight">{t("heading", { courier: courier.name, date: dayLabel })}</h2>
              <div className="mt-0.5 text-sm text-slate-700">{t("summary", { count: rows.length, cod: formatMDL(totalCod, { fixed: true }) })}</div>
            </div>
            <div className="text-right text-sm font-extrabold tracking-tight">CN Deliveries</div>
          </div>
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-sm print:table-fixed print:text-[11px] print:leading-tight">
              <thead>
                <tr>
                  <th className={TH + " no-print w-9"} />
                  <th className={TH + " w-8 print:w-[4%]"}>#</th>
                  <th className={TH + " print:w-[14%]"}>{ts("tracking")}</th>
                  <th className={TH + " print:w-[17%]"}>{t("contact")}</th>
                  <th className={TH}>{ts("address")}</th>
                  <th className={TH + " print:w-[14%]"}>{t("task")}</th>
                  <th className={TH + " text-right print:w-[5%]"} title={ts("pieces")}>{ts("piecesShort")}</th>
                  <th className={TH + " text-right print:w-[10%]"}>{ts("codAmount")}</th>
                  <th className={TH + WIDE + " print:w-[12%]"}>{tc("notes")}</th>
                  <th className={TH + WIDE + " w-28 print:w-[10%]"}>{t("signature")}</th>
                </tr>
              </thead>
              <RouteRows
                courierId={courier.id}
                day={day}
                rows={rows.map((s) => ({
                  id: s.id,
                  address: s.address ?? s.name,
                  cells: (
                    <>
                      <td className={TD + " break-words"}><Tracking className="text-xs print:text-[10px]">{s.trackingNo}</Tracking><div className="text-xs text-slate-600 print:text-[10px]">{s.client.name}</div></td>
                      <td className={TD + " break-words"}>{s.name}{s.phone && <div className="whitespace-nowrap font-semibold tabular-nums">{s.phone}</div>}{s.backup && <div className="whitespace-nowrap text-xs tabular-nums text-slate-600 print:text-[10px]">{s.backup}</div>}</td>
                      <td className={TD + " break-words"}>{s.address ?? "—"}{s.locality && <div className="text-slate-600">{s.locality}</div>}</td>
                      <td className={TD + " break-words font-semibold"}>{t(s.task)}</td>
                      <td className={TD + " text-right tabular-nums"}>{s.pieces}</td>
                      <td className={TD + " whitespace-nowrap text-right font-semibold tabular-nums"}>{colMDL(s.cod)}</td>
                      <td className={TD + WIDE + " whitespace-pre-line break-words text-xs print:text-[10px]"}>{[s.ask, s.notes].filter(Boolean).join("\n")}</td>
                      <td className={TD + WIDE} />
                    </>
                  ),
                }))}
              />
              <tfoot>
                <tr>
                  <td className="no-print" />
                  <td colSpan={6} className="px-2 py-3 text-right text-sm font-bold print:py-1.5">{t("total")}</td>
                  <td className="whitespace-nowrap px-2 py-3 text-right text-base font-bold tabular-nums print:py-1.5 print:text-[12px]">{colMDL(totalCod)}</td>
                  <td colSpan={2} className={WIDE.trim()} />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-10 text-xs text-slate-700">
            <div className="border-t border-slate-900 pt-1.5">{t("officeSignature")}</div>
            <div className="border-t border-slate-900 pt-1.5">{t("courierSignature")}</div>
          </div>
        </div>
        </>
      )}
    </>
  );
}
