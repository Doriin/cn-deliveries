"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PaySheet, type Payee } from "@/components/courier/PaySheet";
import { formatMDL } from "@/lib/money";
import { leaveFor } from "../../BackLink";

type PayClient = Payee & { address: string | null };

/** The clients who are owed money; picking one opens the form. */
export function PayClients({ clients, cash }: { clients: PayClient[]; cash: number }) {
  const t = useTranslations("courier");
  const router = useRouter();
  const [picked, setPicked] = useState<PayClient | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const key = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const shown = clients.filter((c) => key(c.name).includes(key(query.trim())));
  // After a refused save the page reloads with the client's new balance.
  const client = picked && (clients.find((c) => c.id === picked.id) ?? picked);

  return (
    <>
      {clients.length === 0 ? (
        <div className="cr-none"><b>{t("payEmpty")}</b>{t("payEmptyHint")}</div>
      ) : (
        <>
          {clients.length > 6 && (
            <div className="cr-pad">
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("paySearch")} aria-label={t("paySearch")} autoComplete="off" className="cr-input" />
            </div>
          )}
          <ul className="cr-list">
            {shown.map((c) => (
              <li key={c.id}>
                <button type="button" className="cr-row" onClick={() => { setPicked(c); setOpen(true); }}>
                  <div>
                    <b>{c.name}</b>
                    {c.address && <small>{c.address}</small>}
                  </div>
                  <em>{formatMDL(c.balance)}</em>
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <div className="cr-none">{t("payNoMatch")}</div>}
        </>
      )}
      <PaySheet client={client} cash={cash} open={open} onOpenChange={setOpen} onPaid={() => leaveFor(router, "/courier/cash")} />
    </>
  );
}
