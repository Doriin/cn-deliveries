"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { MessageSquare, Phone } from "lucide-react";
import { useOutbox } from "@/components/courier/outbox";
import { formatMDL } from "@/lib/money";
import { cashNow, dayNow, type Checking, type UnsentStep } from "@/lib/unsent";
import { TabTop } from "./CourierTop";
import { Group, None } from "./list";
import { useStepText } from "./stepText";

export type DeliverRow = { id: string; address: string; cod: number; name: string; place: string | null; pieces: string | null; phone: string | null; /** What the recipient asks of the driver. */ note: string | null; /** Why the last try failed. */ why: string | null };
type Day = { deliver: { locality: string | null; stops: DeliverRow[] }[]; retry: DeliverRow[]; delivered: { id: string; address: string; name?: string }[]; checking: Checking[]; cashHeld: number };

/** The deliveries as the server made them at `rendered`, with what the driver has done since, sent or not. `next`: where to go once all are done. */
export function DeliverList({ day, rendered, next }: { day: Day; rendered: number; next: "doneGoClients" | "doneGoDepot" | null }) {
  const t = useTranslations("courier");
  const tr = useTranslations("reason");
  const stepText = useStepText();
  const { steps } = useOutbox();
  const now = dayNow(day, steps, rendered);
  const total = now.left + now.done;
  const after = next ?? (cashNow(day, steps, rendered).total > 0 ? "doneGoCash" : null);

  const row = (s: DeliverRow & { step?: UnsentStep | null }, retry?: boolean) => {
    const reason = s.step?.fields.reason;
    const why = retry && (s.step ? (reason === "OTHER" && s.step.fields.note) || (reason ? tr(reason) : t("retryTitle")) : s.why);
    return (
      <li key={s.id} className="cr-duo">
        <Link href={`/courier/s/${s.id}`} className="cr-row">
          <div>
            <b>{s.address}</b>
            <small>
              {[retry && s.place, s.name, s.pieces].filter(Boolean).join(" · ")}
              {why && <> · <span className="cr-bad">{why}</span></>}
            </small>
            {s.note && <small className="cr-ask"><MessageSquare aria-hidden />{s.note}</small>}
            {s.step?.state === "unsent" && <small className="cr-money">{t("unsentTag")}</small>}
          </div>
          {s.cod > 0 && <em>{formatMDL(s.cod)}</em>}
        </Link>
        {s.phone && <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="cr-dial" aria-label={t("callName", { name: s.name })}><Phone aria-hidden /></a>}
      </li>
    );
  };
  const plain = (key: string, id: string, address: string, sub?: string) => (
    <li key={key}>
      <Link href={`/courier/s/${id}`} className="cr-row">
        <div>
          <b>{address}</b>
          {sub && <small>{sub}</small>}
        </div>
      </Link>
    </li>
  );

  return (
    <>
      <TabTop
        title={t("navDeliver")}
        done={total ? now.done / total : 0}
        sub={now.left ? [now.done ? t("dayProgress", { done: now.done, total }) : t("addresses", { count: now.left }), now.cod > 0 && t("toCollect", { amount: formatMDL(now.cod) })].filter(Boolean).join(", ") : t("nothingToDeliver")}
      />
      {now.deliver.map((g, i) => (
        <Group key={i} title={g.locality ?? t("noPlace")} count={g.stops.length}>{g.stops.map((s) => row(s))}</Group>
      ))}
      {now.retry.length > 0 && <Group title={t("retryTitle")} count={now.retry.length}>{now.retry.map((s) => row(s, true))}</Group>}
      {now.left === 0 &&
        (now.done || after ? <None title={t(now.done ? "doneTitle" : "nothingToDeliver")} hint={after && t(after)} /> : <None title={t("emptyTitle")} hint={t("emptyHint")} />)}
      {now.unsent.length > 0 && (
        <Group title={t("unsentTitle")} count={now.unsent.length}>{now.unsent.map((s) => plain(s.key, s.parcel, s.label, stepText(s)))}</Group>
      )}
      {now.checking.length > 0 && (
        <Group title={t("checkingTitle")} count={now.checking.length} hint={t("checkingHint")}>{now.checking.map((c) => plain(c.id, c.id, c.address, stepText(c)))}</Group>
      )}
      {now.delivered.length > 0 && (
        <details className="cr-fold">
          <summary className="cr-gh">{t("deliveredToday")}<span>{now.delivered.length}</span></summary>
          <ul className="cr-list">{now.delivered.map((s) => plain(s.id, s.id, s.address, s.name))}</ul>
        </details>
      )}
    </>
  );
}
