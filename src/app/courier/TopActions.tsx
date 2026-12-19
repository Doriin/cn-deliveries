"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScanLine } from "lucide-react";
import { isSubScreen } from "./paths";

/** Scan and the account, at the top right of every tab. */
export function TopActions({ scanLabel, children }: { scanLabel: string; children: ReactNode }) {
  if (isSubScreen(usePathname())) return null;
  return (
    <div className="cr-acts">
      <div>
        <Link href="/courier/scan" aria-label={scanLabel} className="cr-ib"><ScanLine aria-hidden /></Link>
        {children}
      </div>
    </div>
  );
}
