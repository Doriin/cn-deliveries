import type { ReactNode } from "react";
import { Navigation, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { mapsUrl } from "@/lib/courier";

/** "ap. 68" never breaks over two lines. */
export const address = (a: string) => a.replace(/(^|[\s,])(ap|et|sc|bl|of|кв|оф)\. /giu, "$1$2. ");

/** The label's last digits, the ones a courier compares with the parcel in hand. */
export const tail = (trackingNo: string) => trackingNo.slice(-4);

/** Pieces worth a mention: only when a parcel (or a list) has more of them than parcels. */
export const morePieces = (parcels: { pieces: number }[]) => {
  const pieces = parcels.reduce((a, p) => a + p.pieces, 0);
  return pieces > parcels.length ? pieces : 0;
};

/** A list under its own heading, which stays at the top while the list scrolls. */
export function Group({ title, count, hint, children }: { title: ReactNode; count?: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h2 className="cr-gh">{title}{count !== undefined && <span>{count}</span>}</h2>
      {hint && <p className="cr-gnote">{hint}</p>}
      <ul className="cr-list">{children}</ul>
    </section>
  );
}

export function None({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="cr-none">
      <b>{title}</b>
      {hint}
      {children}
    </div>
  );
}

/** Where the courier is going and whom they meet, with Call and Map. */
export async function Place({ title, lines, phone, map }: { title: string; lines: (string | null | undefined)[]; phone: string | null; map: (string | null | undefined)[] | null }) {
  const t = await getTranslations("courier");
  return (
    <div className="cr-place">
      <h2>{title}</h2>
      {lines.filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
      {(phone || map) && (
        <div className="cr-two">
          {phone && <a className="cr-btn" href={`tel:${phone.replace(/[^\d+]/g, "")}`}><Phone aria-hidden />{t("call")}</a>}
          {map && <a className="cr-btn" href={mapsUrl(map)} target="_blank" rel="noreferrer"><Navigation aria-hidden />{t("map")}</a>}
        </div>
      )}
    </div>
  );
}

/** Label and value, one per line; a `wide` value (a note, the contents) goes under its label. Empty values are left out. */
export function Facts({ rows }: { rows: ({ label: string; value: ReactNode; sum?: boolean; wide?: boolean } | null | false)[] }) {
  return (
    <dl className="cr-dl">
      {rows.map((r) => r && r.value ? <div key={r.label} data-sum={r.sum || undefined} data-wide={r.wide || undefined}><dt>{r.label}</dt><dd>{r.value}</dd></div> : null)}
    </dl>
  );
}
