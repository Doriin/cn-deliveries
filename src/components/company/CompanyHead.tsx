import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PageHeader, cx } from "@/components/ui";

/** The top of the two lists: the company's people and its vehicles, one click apart. */
export async function CompanyHead({ tab, actions }: { tab: "staff" | "vehicles"; actions?: ReactNode }) {
  const t = await getTranslations("company");
  return (
    <>
      <PageHeader title={t("title")} actions={actions} />
      <nav className="mb-5 inline-flex rounded-[10px] bg-slate-900/5 p-0.5" aria-label={t("title")}>
        {(["staff", "vehicles"] as const).map((k) => (
          <Link
            key={k}
            href={`/company/${k}`}
            aria-current={k === tab ? "page" : undefined}
            className={cx("flex h-9 items-center rounded-lg px-4 text-[13px] font-semibold transition-colors duration-150", k === tab ? "bg-white text-ink-950 shadow-sm" : "text-slate-600 hover:text-slate-900")}
          >
            {t(`tab.${k}`)}
          </Link>
        ))}
      </nav>
    </>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors duration-150 hover:text-slate-900"><ArrowLeft className="h-4 w-4" aria-hidden />{children}</Link>;
}
