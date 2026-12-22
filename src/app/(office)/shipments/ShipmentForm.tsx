"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/ActionForm";
import { Combobox } from "@/components/Combobox";
import { fillFields, KnownRecipient } from "@/components/KnownRecipient";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, Field, Input, Select, Textarea, btnClass, cx } from "@/components/ui";
import { saveShipment } from "@/app/actions/shipments";
import { calculateFee } from "@/lib/pricing";
import { formatMDL, parseKg, parseMDL } from "@/lib/money";
import { normalizeLocality } from "@/lib/text";
import { DeliveryDateField } from "./DeliveryDateField";

export type ShipmentFormData = {
  clients: { id: string; name: string; feeMode: string; prices: Record<string, number> }[];
  zones: { id: string; name: string; basePrice: number; includedKg: number; extraPerKg: number }[];
  localities: { name: string; key: string; zoneId: string }[];
  couriers: { id: string; name: string }[];
  initial?: Record<string, string>;
  /** A delivered order: its payment changes with the COD, unless `codLock` (an error key) says why the COD stays. */
  delivered?: { codLock: string | null; payment: { amount: number } | null };
};

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", strong ? "text-base font-bold text-ink-950" : "text-sm", muted && "text-slate-400")}>
      <dt className={strong ? "" : "text-slate-500"}>{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

/** What "Save and add another" keeps for the next order: usually the same day, courier and sender. */
const CARRY = ["desiredDate", "courierId", "senderName", "senderPhone", "senderAddress", "feeMode"] as const;
let carried: Record<string, string> = {};

/**
 * An office order, new or changed. `initial.created` is set on the form that follows "Save and add another".
 * `initial.version` (the order's last change, ms) lets the server refuse a save over someone else's newer change.
 */
export function ShipmentForm({ clients, zones, localities, couriers, initial: given = {}, delivered }: ShipmentFormData) {
  const t = useTranslations("shipments");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const [initial] = useState(() => (given.created ? { ...carried, ...given } : given));
  const findLocality = (v: string) => localities.find((l) => l.key === normalizeLocality(v));
  const [clientId, setClientId] = useState(initial.clientId ?? "");
  const [zoneId, setZoneId] = useState(initial.zoneId ?? "");
  const [weight, setWeight] = useState(initial.weightKg ?? "");
  const [feeOverride, setFeeOverride] = useState(initial.feeOverride ?? "");
  const [cod, setCod] = useState(initial.codAmount ?? "");
  // The zone follows a known locality; it stays as chosen by hand otherwise.
  const [zoneAuto, setZoneAuto] = useState(() => !!initial.zoneId && findLocality(initial.recipientLocality ?? "")?.zoneId === initial.zoneId);
  const [zoneAsk, setZoneAsk] = useState(false);
  const [phone, setPhone] = useState(initial.recipientPhone ?? "");
  const [locality, setLocality] = useState(initial.recipientLocality ?? "");
  const recipient = useRef<HTMLInputElement>(null);
  const clientOptions = useMemo(() => clients.map((c) => ({ value: c.id, label: c.name })), [clients]);
  const places = useMemo(() => localities.map((l) => ({ value: l.key, label: l.name, hint: zones.find((z) => z.id === l.zoneId)?.name })), [localities, zones]);
  useEffect(() => {
    if (initial.created) recipient.current?.focus();
  }, [initial.created]);

  const client = clients.find((c) => c.id === clientId);
  const zone = zones.find((z) => z.id === zoneId);
  const price = useMemo(() => {
    if (!zone) return null;
    const base = client?.prices[zone.id] ?? zone.basePrice;
    const total = calculateFee({ basePrice: base, includedKg: zone.includedKg, extraPerKg: zone.extraPerKg, weightGrams: parseKg(weight) ?? 0 });
    return { base, extra: total - base, total, special: client?.prices[zone.id] !== undefined };
  }, [zone, weight, client]);
  const manualFee = feeOverride.trim() ? parseMDL(feeOverride) : null;
  const fee = manualFee ?? price?.total ?? null;
  const codBani = parseMDL(cod) ?? 0;
  const codHint = () => {
    if (delivered?.codLock) return te(delivered.codLock);
    const paid = delivered?.payment;
    if (!paid || cod === (initial.codAmount ?? "") || codBani === paid.amount) return t("codHint");
    const values = { from: formatMDL(paid.amount), to: formatMDL(codBani) };
    return <span className="font-medium text-slate-900" role="status">{t(codBani > 0 ? "codMovesPayment" : "codRemovesPayment", values)}</span>;
  };

  function onLocality(v: string) {
    setLocality(v);
    const hit = findLocality(v);
    if (hit) {
      setZoneId(hit.zoneId);
      setZoneAuto(true);
      setZoneAsk(false);
    } else if (zoneAuto) {
      // A place that is not in the list: the zone of the last known one would give the wrong price.
      setZoneId("");
      setZoneAuto(false);
      setZoneAsk(true);
    }
  }

  return (
    <ActionForm action={saveShipment} className="grid items-start gap-5 xl:grid-cols-3">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {initial.version && <input type="hidden" name="version" value={initial.version} />}
      <div className="space-y-5 xl:col-span-2">
        <Card title={t("senderSection")}>
          <div className="grid gap-4 md:grid-cols-3">
            <Field label={t("client") + " *"} className="md:col-span-2">
              <Combobox name="clientId" required options={clientOptions} value={clientId} onChange={setClientId} autoFocus={!initial.id && !initial.clientId} />
            </Field>
            <Field label={t("feeMode")}>
              <Select name="feeMode" defaultValue={initial.feeMode ?? ""} key={clientId}>
                <option value="">{tc("default")}{client ? ` (${tc(`feeMode.${client.feeMode}`)})` : ""}</option>
                <option value="INVOICE">{tc("feeMode.INVOICE")}</option>
                <option value="DEDUCT_FROM_COD">{tc("feeMode.DEDUCT_FROM_COD")}</option>
              </Select>
            </Field>
            <Field label={t("senderName")}><Input name="senderName" autoComplete="off" defaultValue={initial.senderName} /></Field>
            <Field label={t("senderPhone")}><Input name="senderPhone" type="tel" inputMode="tel" autoComplete="off" defaultValue={initial.senderPhone} /></Field>
            <Field label={t("senderAddress")} hint={t("senderHint")}><Input name="senderAddress" autoComplete="off" defaultValue={initial.senderAddress} /></Field>
          </div>
        </Card>

        <Card title={t("recipient")}>
          <div className="grid gap-4 md:grid-cols-2">
            {/* The phone comes first: a known one fills in the rest. */}
            <Field label={t("recipientPhone") + " *"}><Input ref={recipient} name="recipientPhone" type="tel" inputMode="tel" required autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+373 69 123 456" /></Field>
            <Field label={t("recipientName") + " *"}><Input name="recipientName" required autoComplete="off" defaultValue={initial.recipientName} /></Field>
            {!initial.id && (
              <KnownRecipient
                phone={phone}
                base="/shipments"
                onFill={(r) => {
                  const form = recipient.current?.form;
                  fillFields(form, { recipientName: r.name, recipientLocality: r.locality, recipientAddress: r.address, backupPhone: r.backupPhone });
                  form?.querySelector<HTMLInputElement>("[name=weightKg]")?.focus();
                }}
              />
            )}
            <Field label={t("locality")}>
              <Combobox name="recipientLocality" free options={places} value={locality} onChange={onLocality} />
            </Field>
            <Field label={t("zone")} hint={zoneAsk ? <span className="font-medium text-amber-800">{t("zonePick")}</span> : zoneAuto ? t("zoneAuto") : t("zoneHint")}>
              <Select name="zoneId" value={zoneId} onChange={(e) => { setZoneId(e.target.value); setZoneAuto(false); setZoneAsk(false); }}>
                <option value="">—</option>
                {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </Select>
            </Field>
            <Field label={t("address") + " *"} className="md:col-span-2"><Input name="recipientAddress" required autoComplete="off" defaultValue={initial.recipientAddress} /></Field>
            <Field label={t("backupPhone")} hint={t("backupHint")}><Input name="backupPhone" type="tel" inputMode="tel" autoComplete="off" defaultValue={initial.backupPhone} placeholder="+373 69 123 456" /></Field>
          </div>
        </Card>

        <Card title={t("parcel")}>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <Field label={t("type")}>
              <Select name="type" defaultValue={initial.type ?? "PARCEL"}>
                <option value="PARCEL">{t("typeParcel")}</option>
                <option value="DOCUMENTS">{t("typeDocuments")}</option>
              </Select>
            </Field>
            <Field label={t("weightKg")}><Input name="weightKg" inputMode="decimal" autoComplete="off" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="0" /></Field>
            <Field label={t("pieces")}><Input name="pieces" type="number" inputMode="numeric" min={1} defaultValue={initial.pieces ?? "1"} /></Field>
            <Field label={t("codAmount")} hint={codHint()}><Input name="codAmount" inputMode="decimal" autoComplete="off" value={cod} onChange={(e) => setCod(e.target.value)} placeholder="0" readOnly={!!delivered?.codLock} className={delivered?.codLock ? "bg-slate-50 text-slate-500" : undefined} /></Field>
            <Field label={t("contents")} className="sm:col-span-2 md:col-span-4"><Input name="contents" autoComplete="off" defaultValue={initial.contents} /></Field>
          </div>
        </Card>

        <Card title={t("delivery")}>
          <div className="grid gap-4 md:grid-cols-3">
            <DeliveryDateField defaultValue={initial.desiredDate} />
            <Field label={t("courier")}>
              <Select name="courierId" defaultValue={initial.courierId ?? ""}>
                <option value="">{t("noCourier")}</option>
                {couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label={t("fee")} hint={price ? `${t("calculated")}: ${formatMDL(price.total)}` : t("feeNeedsZone")}>
              <Input name="feeOverride" inputMode="decimal" autoComplete="off" value={feeOverride} onChange={(e) => setFeeOverride(e.target.value)} placeholder={price ? String(price.total / 100) : ""} />
            </Field>
            <Field label={tc("notes")} className="md:col-span-3"><Textarea name="notes" rows={2} defaultValue={initial.notes} /></Field>
          </div>
        </Card>
      </div>

      <aside className="sticky bottom-[var(--float-gap,0.75rem)] z-10 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[var(--d-r-box)] bg-white px-5 py-3.5 shadow-float ring-1 ring-slate-900/5 xl:top-20 xl:bottom-auto xl:block xl:p-5 xl:shadow-card">
        <h2 className="mb-3 hidden text-[15px] font-semibold text-slate-900 xl:block">{t("summary")}</h2>
        <dl className="hidden space-y-2 xl:block">
          <Line label={`${t("basePrice")}${zone ? ` · ${zone.name}` : ""}${price?.special ? ` (${t("clientPrice")})` : ""}`} value={price ? formatMDL(price.base) : "—"} muted={!price} />
          <Line label={t("extraWeight")} value={price?.extra ? `+ ${formatMDL(price.extra)}` : "—"} muted={!price?.extra} />
          {manualFee !== null && <Line label={t("manual")} value={formatMDL(manualFee)} />}
        </dl>
        <dl className="min-w-40 space-y-2 xl:mt-3 xl:border-t xl:border-slate-100 xl:pt-3">
          <Line strong label={t("total")} value={fee !== null ? formatMDL(fee) : "—"} />
          <div className="hidden xl:block"><Line label={t("toCollect")} value={codBani ? formatMDL(codBani) : "—"} muted={!codBani} /></div>
        </dl>
        {!price && <p className="mt-2 hidden text-xs text-slate-500 xl:block">{t("feeNeedsZone")}</p>}
        {/* "Save" comes first in the form, so Enter in a field saves with it. */}
        <div className="ml-auto flex flex-wrap gap-2 xl:mt-4 xl:flex-col">
          <SubmitButton className="order-2 min-w-32 xl:order-1 xl:w-full">{tc("save")}</SubmitButton>
          {!initial.id && (
            <SubmitButton
              variant="secondary"
              name="next"
              value="new"
              className="order-1 xl:order-2 xl:w-full"
              onClick={(e) => {
                const fd = new FormData(e.currentTarget.form!);
                carried = Object.fromEntries(CARRY.map((k) => [k, String(fd.get(k) ?? "")]));
              }}
            >
              {t("saveAndNew")}
            </SubmitButton>
          )}
          {initial.id && <Link href={`/shipments/${initial.id}`} className={cx(btnClass("ghost"), "order-1 xl:order-2 xl:w-full")}>{t("cancel")}</Link>}
        </div>
      </aside>
    </ActionForm>
  );
}
