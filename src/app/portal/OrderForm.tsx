"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { DeliveryDateField } from "@/app/(office)/shipments/DeliveryDateField";
import { saveOrder } from "@/app/actions/portal";
import type { FormState } from "@/components/ActionForm";
import { Combobox } from "@/components/Combobox";
import { fillFields, KnownRecipient } from "@/components/KnownRecipient";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { todayMD } from "@/lib/dates";
import { formatMDL, parseKg, parseMDL } from "@/lib/money";
import { calculateFee } from "@/lib/pricing";
import { newSendKey, SEND_KEY } from "@/lib/sendKey";
import { normalizeLocality } from "@/lib/text";
import { nextDraft, readDraft, toDraft } from "./orderDraft";
import { PortalForm } from "./PortalForm";

export type OrderFormData = {
  /** The client's own address, used when the pickup address is left empty. */
  address: string | null;
  /** Prices in bani, the client's own. */
  zones: { id: string; name: string; price: number; includedKg: number; extraPerKg: number }[];
  localities: { name: string; key: string; zoneId: string }[];
  /** The order being changed. */
  initial?: {
    id: string;
    /** The order's `updatedAt` in ms, so that a save over changes made meanwhile is refused. */
    version: number;
    fields: Record<string, string>;
    /** Set by the office; holds while the locality stays the same. */
    zoneId: string | null;
    /** Price set by hand, bani; holds while the locality and weight stay the same. */
    manualFee: number | null;
    /** False when the notes belong to the office. */
    ownNotes: boolean;
  };
};

type Props = OrderFormData & {
  /** Where a new order is kept on this device until it is sent. */
  draftKey?: string;
  /** The company's phone, offered when the order can no longer be changed. */
  phone?: string;
};

function Line({ label, value, strong }: { label: string; value: string | null; strong?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", strong ? "border-t border-slate-100 pt-3 text-base font-bold text-ink-950" : "text-sm", !value && "text-slate-400")}>
      <dt className={strong ? "" : "text-slate-500"}>{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value ?? "—"}</dd>
    </div>
  );
}

/** Enter in a field goes to the next one: only the buttons send the order. */
function enterToNext(e: KeyboardEvent<HTMLElement>) {
  const el = e.target;
  if (e.key !== "Enter" || !(el instanceof HTMLInputElement) || !el.form || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const fields = [...el.form.querySelectorAll<HTMLInputElement>("input:not([type=hidden], [data-now]), select, textarea")].filter((f) => !f.disabled);
  fields[fields.indexOf(el) + 1]?.focus();
}

/** A client's order: who it goes to, what is in it, when and from where. The price follows from the locality and weight. */
export function OrderForm(props: Props) {
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  // Before the first paint, so a kept order shows at once.
  useLayoutEffect(() => {
    if (props.draftKey) setDraft(readDraft(localStorage.getItem(props.draftKey), todayMD()));
  }, [props.draftKey]);
  return <Fields key={draft ? "draft" : "blank"} {...props} fields={props.initial?.fields ?? draft ?? {}} />;
}

function Fields({ address, zones, localities, initial, draftKey, phone, fields: f }: Props & { fields: Record<string, string> }) {
  const t = useTranslations("portal");
  const ts = useTranslations("shipments");
  const tc = useTranslations("common");
  const [locality, setLocality] = useState(f.recipientLocality ?? "");
  const [tel, setTel] = useState(f.recipientPhone ?? "");
  const places = useMemo(() => localities.map((l) => ({ value: l.key, label: l.name })), [localities]);
  const [typing, setTyping] = useState(false);
  const [weight, setWeight] = useState(f.weightKg ?? "");
  const [cod, setCod] = useState(f.codAmount ?? "");
  const box = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touched = useRef(false);
  const sent = useRef(false);
  /** Set by the first try: a repeat, also from an order kept on the device, is then the same order. */
  const sendKey = useRef(f.sendKey);

  const keep = useCallback(() => {
    clearTimeout(timer.current);
    if (!draftKey || !touched.current || sent.current || !form.current) return;
    const fd = new FormData(form.current);
    // While saving, the fields are disabled and missing from the form data.
    if (!fd.has("recipientName")) return;
    const d = toDraft(fd);
    if (d) localStorage.setItem(draftKey, JSON.stringify({ ...d, sendKey: sendKey.current }));
    else localStorage.removeItem(draftKey);
  }, [draftKey]);
  const keepSoon = () => {
    touched.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(keep, 300);
  };
  useEffect(() => {
    form.current = box.current?.closest("form") ?? null;
    if (!draftKey) return;
    const hidden = () => document.visibilityState === "hidden" && keep();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", keep);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", keep);
      keep();
    };
  }, [draftKey, keep]);

  const submit = useCallback(
    async (state: FormState, fd: FormData): Promise<FormState> => {
      fd.set(SEND_KEY, (sendKey.current ??= newSendKey()));
      if (draftKey) localStorage.setItem(draftKey, JSON.stringify({ ...toDraft(fd), sendKey: sendKey.current }));
      const result = await saveOrder(state, fd);
      // The first try arrived with something else in it: from here on this is another order.
      if (result.error === "orderAlreadySent") {
        sendKey.current = newSendKey();
        if (draftKey) localStorage.setItem(draftKey, JSON.stringify({ ...toDraft(fd), sendKey: sendKey.current }));
      }
      if (!result.nextPath) return result;
      // The form opens the next page and stays disabled until it shows; the order is no longer kept on the device.
      sent.current = true;
      if (draftKey) {
        const next = fd.get("next") === "new" ? nextDraft(fd) : null;
        if (next) localStorage.setItem(draftKey, JSON.stringify(next));
        else localStorage.removeItem(draftKey);
      }
      return result;
    },
    [draftKey],
  );

  const key = normalizeLocality(locality);
  const samePlace = !!initial && key === normalizeLocality(f.recipientLocality ?? "");
  const zoneId = (samePlace && initial.zoneId) || localities.find((l) => l.key === key)?.zoneId;
  const zone = zones.find((z) => z.id === zoneId);
  const grams = parseKg(weight) ?? 0;
  const manual = samePlace && grams === (parseKg(f.weightKg ?? "") ?? 0) ? initial.manualFee : null;
  const total = manual ?? (zone ? calculateFee({ basePrice: zone.price, includedKg: zone.includedKg, extraPerKg: zone.extraPerKg, weightGrams: grams }) : null);
  const codBani = parseMDL(cod) ?? 0;

  return (
    <PortalForm action={submit} phone={phone} className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-3">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      {initial && <input type="hidden" name="version" value={initial.version} />}
      <div ref={box} className="contents" onKeyDown={enterToNext} onChange={keepSoon} onClick={keepSoon}>
        <div className="space-y-8 lg:col-span-2">
          <Card title={ts("recipient")}>
            <div className="grid gap-4 md:grid-cols-2">
              {/* The phone comes first: a known one fills in the rest. */}
              <Field label={ts("recipientPhone") + " *"}><Input name="recipientPhone" type="tel" inputMode="tel" required maxLength={500} autoComplete="off" enterKeyHint="next" placeholder="+373 69 123 456" value={tel} onChange={(e) => setTel(e.target.value)} /></Field>
              <Field label={ts("recipientName") + " *"}><Input name="recipientName" required maxLength={500} autoComplete="off" enterKeyHint="next" defaultValue={f.recipientName} /></Field>
              {!initial && (
                <KnownRecipient
                  phone={tel}
                  base="/portal/orders"
                  onFill={(r) => {
                    fillFields(form.current, { recipientName: r.name, recipientLocality: r.locality, recipientAddress: r.address, backupPhone: r.backupPhone });
                    form.current?.querySelector<HTMLInputElement>("[name=weightKg]")?.focus();
                  }}
                />
              )}
              <Field label={ts("locality") + " *"}>
                <div onBlur={() => setTyping(false)}><Combobox name="recipientLocality" free required options={places} value={locality} onChange={(v) => { setLocality(v); setTyping(true); }} /></div>
              </Field>
              <Field label={ts("address") + " *"}><Input name="recipientAddress" required maxLength={500} autoComplete="off" enterKeyHint="next" defaultValue={f.recipientAddress} /></Field>
              <Field label={ts("backupPhone")} hint={t("backupHint")}><Input name="backupPhone" type="tel" inputMode="tel" maxLength={500} autoComplete="off" enterKeyHint="next" placeholder="+373 69 123 456" defaultValue={f.backupPhone} /></Field>
            </div>
          </Card>

          <Card title={ts("parcel")}>
            <div className="grid grid-cols-2 items-end gap-4 md:grid-cols-4">
              <Field label={ts("type")}>
                <Select name="type" defaultValue={f.type ?? "PARCEL"}>
                  <option value="PARCEL">{ts("typeParcel")}</option>
                  <option value="DOCUMENTS">{ts("typeDocuments")}</option>
                </Select>
              </Field>
              <Field label={ts("weightKg")}><Input name="weightKg" inputMode="decimal" autoComplete="off" enterKeyHint="next" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="0" /></Field>
              <Field label={ts("pieces")}><Input name="pieces" type="number" inputMode="numeric" min={1} max={999} enterKeyHint="next" defaultValue={f.pieces ?? "1"} /></Field>
              <Field label={`${ts("codAmount")} (MDL)`}><Input name="codAmount" inputMode="decimal" autoComplete="off" enterKeyHint="next" value={cod} onChange={(e) => setCod(e.target.value)} placeholder="0" /></Field>
              <p className="col-span-full -mt-1 text-xs text-slate-500">{t("codHint")}</p>
              <Field label={ts("contents")} className="col-span-full"><Input name="contents" maxLength={500} autoComplete="off" enterKeyHint="next" defaultValue={f.contents} /></Field>
            </div>
          </Card>

          <Card title={t("pickupAndDelivery")}>
            <div className="grid gap-4 md:grid-cols-2">
              {/* An order that already has an earlier date may keep it. */}
              <DeliveryDateField defaultValue={f.desiredDate} min={f.desiredDate && f.desiredDate < todayMD() ? f.desiredDate : todayMD()} />
              <Field label={t("pickupAddress") + (address ? "" : " *")} hint={address && t("pickupHint", { address })}>
                <Input name="senderAddress" required={!address} maxLength={500} autoComplete="off" enterKeyHint="next" defaultValue={f.senderAddress} />
              </Field>
              {(!initial || initial.ownNotes) && (
                <Field label={t("courierNotes")} className="md:col-span-2"><Textarea name="notes" rows={2} maxLength={500} defaultValue={f.notes} /></Field>
              )}
            </div>
          </Card>
        </div>

        {/* Not sticky on phones, where the portal's menu sits at the bottom of the screen. */}
        <aside className="ui-card p-5 lg:sticky lg:top-20">
          <dl className="space-y-3">
            {manual === null && zone && (
              <>
                <Line label={`${ts("basePrice")} · ${zone.name}`} value={formatMDL(zone.price)} />
                {total! > zone.price && <Line label={ts("extraWeight")} value={`+ ${formatMDL(total! - zone.price)}`} />}
              </>
            )}
            <Line label={ts("toCollect")} value={codBani ? formatMDL(codBani) : null} />
            <Line strong label={ts("total")} value={total === null ? null : formatMDL(total)} />
          </dl>
          {total === null && <p className="mt-2 text-xs text-slate-500">{key && !typing ? t("localityUnknown") : t("feeNeedsLocality")}</p>}
          <div className="mt-4 flex flex-col gap-2">
            <SubmitButton>{initial ? tc("save") : t("send")}</SubmitButton>
            {!initial && <SubmitButton variant="secondary" name="next" value="new">{t("sendAndNew")}</SubmitButton>}
          </div>
        </aside>
      </div>
    </PortalForm>
  );
}
