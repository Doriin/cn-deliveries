"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Phone } from "lucide-react";

const OfficePhone = createContext<string | null>(null);

/** The office's number (COMPANY_PHONE), given by the layout so that even the error screen can call it. */
export function OfficePhoneProvider({ phone, children }: { phone: string | null; children: ReactNode }) {
  return <OfficePhone.Provider value={phone}>{children}</OfficePhone.Provider>;
}

/** "Call the office", or nothing when the office has no number set. */
export function CallOffice({ label, button }: { label: string; button?: boolean }) {
  const phone = useContext(OfficePhone);
  if (!phone) return null;
  return (
    <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={button ? "cr-btn" : "cr-call"}>
      <Phone aria-hidden />{label}
    </a>
  );
}
