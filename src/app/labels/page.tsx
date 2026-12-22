import { getTranslations } from "next-intl/server";
import { fmtDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireUser, OFFICE_ROLES } from "@/lib/auth";
import { barcodeSvg, qrSvg } from "@/lib/labels";
import { baseUrl } from "@/lib/shopApi";
import { trackPath } from "@/lib/trackLink";
import { formatKg, formatMDL } from "@/lib/money";
import { Tag } from "lucide-react";
import { PrintButton } from "@/components/PrintButton";
import { LogoMark } from "@/components/Logo";
import { BackLink, EmptyState } from "@/components/ui";
import { headers } from "next/headers";

// The address gets up to 4 lines, one less for each extra line above or below it, so the label never overflows.
const ADDRESS_LINES = ["line-clamp-2", "line-clamp-3", "line-clamp-4"];

export default async function LabelsPage({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  await requireUser(OFFICE_ROLES);
  const sp = await searchParams;
  const ids = ([] as string[]).concat(sp.ids ?? []).flatMap((s) => s.split(",")).filter(Boolean);
  const t = await getTranslations("labels");
  const rows = await db.shipment.findMany({ where: { id: { in: ids } }, include: { client: true, zone: true }, orderBy: { trackingNo: "asc" } });
  // QR codes open this TMS's public tracking page with the parcel's key (couriers' scanners read the number in it).
  const base = baseUrl(await headers());
  // A label for every box, numbered 1/3, 2/3, 3/3, so none of them travels without one.
  const labels = rows.flatMap((s) => {
    const codes = { qr: qrSvg(`${base}${trackPath(s)}`), bar: barcodeSvg(s.trackingNo) };
    return Array.from({ length: Math.max(1, s.pieces) }, (_, i) => ({ s, codes, piece: i + 1 }));
  });
  return (
    <div className="min-h-dvh bg-slate-200 pb-10 print:min-h-0 print:bg-white print:pb-0">
      <style>{`@page { size: 100mm 150mm; margin: 0; } @media print { .label { box-shadow: none !important; margin: 0 !important; } .label + .label { break-before: page; } }`}</style>
      <div className="no-print sticky top-0 z-10 mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-900/10 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <BackLink href="/shipments" className="">{t("back")}</BackLink>
        <span className="flex-1 text-sm text-slate-600">{rows.length > 0 && t("hint")}</span>
        {rows.length > 0 && <PrintButton label={t("print", { count: labels.length })} auto />}
      </div>
      {rows.length === 0 && (
        <div className="no-print mx-auto max-w-md rounded-[var(--d-r-box)] bg-white shadow-card ring-1 ring-slate-900/5">
          <EmptyState icon={Tag} title={t("empty")} hint={t("emptyHint")} />
        </div>
      )}
      {labels.map(({ s, codes, piece }) => (
        <div key={`${s.id}-${piece}`} className="label mx-auto mb-6 flex h-[150mm] w-[100mm] flex-col overflow-hidden bg-white p-[5mm] text-[10pt] leading-snug text-black shadow-lg">
          <div className="flex items-center justify-between border-b-2 border-black pb-1.5">
            <div className="flex items-center gap-[2mm] whitespace-nowrap text-[14pt] font-extrabold leading-none tracking-tight">
              {/* The company boxes in plain black lines, so they print cleanly on a thermal label. */}
              <LogoMark size={28} color="#000" className="h-[8mm] w-[8mm]" />
              <span className="font-normal tracking-[0.02em]" style={{ fontFamily: '"Times New Roman", Tinos, "Liberation Serif", "Noto Serif", serif' }}>CN DELIVERIES</span>
            </div>
            <div className="whitespace-nowrap text-right text-[8pt] leading-tight">{process.env.COMPANY_PHONE && <div>{process.env.COMPANY_PHONE}</div>}<div>cn-deliveries.com</div></div>
          </div>
          <div className="mt-2 flex items-start justify-between gap-2">
            <div>
              <div className="font-mono text-[13pt] font-bold">{s.trackingNo}</div>
              <div className="text-[8pt]">{fmtDate(s.createdAt)} · {s.zone?.nameRo ?? "—"}</div>
            </div>
            <div className="h-[24mm] w-[24mm] shrink-0" dangerouslySetInnerHTML={{ __html: codes.qr }} />
          </div>
          <div className="mt-[3mm] h-[13mm] w-full shrink-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: codes.bar }} />
          {/* Long names, addresses and notes are cut to a few lines, so the weight, pieces and COD always print at the bottom. */}
          <div className="mt-2 min-h-0 flex-1 overflow-hidden border-t border-black pt-1.5">
            <div className="text-[7pt] font-bold uppercase tracking-wide">{t("to")}</div>
            <div className="line-clamp-2 text-[15pt] font-bold leading-tight">{s.recipientName}</div>
            <div className="text-[13pt] font-semibold">{s.recipientPhone}</div>
            {s.backupPhone && <div className="text-[9pt]">{t("backup")}: {s.backupPhone}</div>}
            <div className={`mt-[1mm] text-[13pt] leading-snug ${ADDRESS_LINES[2 - (s.notes ? 1 : 0) - (s.backupPhone ? 1 : 0)]}`}>{s.recipientAddress}</div>
            {s.recipientLocality && <div className="mt-[1mm] truncate text-[15pt] font-extrabold uppercase leading-tight tracking-tight">{s.recipientLocality}</div>}
          </div>
          <div className="mt-2 shrink-0 border-t border-black pt-1.5 text-[8.5pt]">
            <div className="text-[7pt] font-bold uppercase tracking-wide">{t("from")}</div>
            <div className="truncate">{s.senderName ?? s.client.name}{(s.senderPhone ?? s.client.phone) && ` · ${s.senderPhone ?? s.client.phone}`}</div>
          </div>
          {s.notes && <div className="mt-1 line-clamp-2 shrink-0 whitespace-pre-line text-[8pt]">{s.notes}</div>}
          <div className="mt-2 grid shrink-0 grid-cols-3 gap-1 border-t-2 border-black pt-1.5 text-center">
            <div><div className="text-[7pt] uppercase">{t("weight")}</div><div className="font-bold">{s.weightGrams ? formatKg(s.weightGrams) : "—"}</div></div>
            <div><div className="text-[7pt] uppercase">{t("pieces")}</div><div className="font-bold">{s.pieces > 1 ? `${piece} / ${s.pieces}` : s.pieces}</div></div>
            <div className={s.codAmount ? "bg-black text-white" : ""}><div className="text-[7pt] uppercase">{t("cod")}</div><div className="font-bold">{s.codAmount ? formatMDL(s.codAmount) : "0"}</div></div>
          </div>
        </div>
      ))}
    </div>
  );
}
