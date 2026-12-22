import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { BrandLogo } from "./Logo";
import { cx } from "./ui";

/** A page that could not be shown: what happened and the way on. Alone on screen it carries the logo; inside the office it sits in the page. */
export function ProblemView({ icon: Icon, title, text, children, alone }: { icon: LucideIcon; title: string; text: string; children: ReactNode; alone?: boolean }) {
  const body = (
    <div className={cx("text-center", alone ? "ui-card p-8" : "px-6 py-16")}>
      <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-[var(--d-r-box)] bg-slate-100 text-slate-600"><Icon className="h-6 w-6" aria-hidden /></div>
      <h1 className="ui-page-title">{title}</h1>
      <p className="mx-auto mt-2 max-w-xs text-sm text-slate-600">{text}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  );
  if (!alone) return body;
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><BrandLogo width={170} lazy /></div>
        {body}
      </div>
    </div>
  );
}
