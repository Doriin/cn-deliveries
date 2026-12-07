"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, HandCoins } from "lucide-react";
import { EmptyState, Input } from "@/components/ui";
import { PaySheet, type Payee } from "@/components/courier/PaySheet";
import { formatMDL } from "@/lib/money";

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
        <EmptyState icon={HandCoins} title={t("payEmpty")} hint={t("payEmptyHint")} />
      ) : (
        <section className="cr-sec">
          {clients.length > 6 && (
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("paySearch")} aria-label={t("paySearch")} autoComplete="off" className="cr-field mb-2 w-full" />
          )}
          <ul className="cr-rows">
            {shown.map((c) => (
              <li key={c.id}>
                <button type="button" className="cr-li cr-tap" onClick={() => { setPicked(c); setOpen(true); }}>
                  <div>
                    <b>{c.name}</b>
                    {c.address && <span>{c.address}</span>}
                  </div>
                  <em>{formatMDL(c.balance)}</em>
                  <ChevronRight aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="cr-hint py-4">{t("payNoMatch")}</p>}
        </section>
      )}
      <PaySheet client={client} cash={cash} open={open} onOpenChange={setOpen} onPaid={() => router.push("/courier/cash")} />
    </>
  );
}
