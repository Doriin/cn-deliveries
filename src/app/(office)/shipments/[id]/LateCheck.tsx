import type { ReactNode } from "react";
import type { getTranslations } from "next-intl/server";
import { CloudOff } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { settleLateStepAction } from "@/app/actions/shipments";
import { fmtDateTime, fmtDayShort } from "@/lib/dates";
import type { WaitingStep, Waiting } from "@/lib/lateSteps";
import { formatMDL } from "@/lib/money";

type T = Awaited<ReturnType<typeof getTranslations>>;

const Proof = ({ path, label }: { path: string; label: string }) => (
  <a href={`/api/files/${path}`} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 transition-shadow duration-150 hover:shadow-raised">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={`/api/files/${path}`} alt={label} className="h-24 w-32 object-cover" />
  </a>
);

/** What a driver did, in the words of the parcel's history. */
export function LateStepLines({ step, t, ts, tr, tc, locale }: { step: Omit<WaitingStep, "user" | "shipment">; t: T; ts: T; tr: T; tc: T; locale: string }) {
  const lines: ReactNode[] = [
    step.note,
    step.newDate && `${t("desiredDate")}: ${fmtDayShort(step.newDate, locale)}`,
    step.receivedBy && `${t("receivedBy")}: ${step.receivedBy}`,
    !!step.codAmount && step.codMethod && `${t("lateCollected")}: ${formatMDL(step.codAmount)}, ${tc(`method.${step.codMethod}`)}${step.receiptNo ? `, ${t("receiptShort", { no: step.receiptNo })}` : ""}`,
  ];
  return (
    <>
      <div className="font-semibold text-slate-900">{ts(step.toStatus)}{step.reason && <span className="font-normal"> · {tr(step.reason)}</span>}</div>
      {lines.map((l, i) => l && <div key={i} className="mt-0.5 whitespace-pre-line text-slate-700">{l}</div>)}
      {(step.photoPath || step.signaturePath) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {step.photoPath && <Proof path={step.photoPath} label={t("photo")} />}
          {step.signaturePath && <Proof path={step.signaturePath} label={t("signature")} />}
        </div>
      )}
    </>
  );
}

/**
 * A driver worked on the parcel without signal while the office changed it: both versions side by side, and the office picks
 * the one that stays. `now`: the parcel as it is, one fact a line. `moves`: another driver has it by now. `compensation`: bani
 * written for it as lost, cancelled if the driver's version stays.
 */
export function LateCheck({ waiting, now, codAmount, moves, compensation, t, ts, tr, tc, locale }: { waiting: Waiting; now: ReactNode[]; codAmount: number; moves: boolean; compensation: number; t: T; ts: T; tr: T; tc: T; locale: string }) {
  const { last, steps, cash } = waiting;
  const collected = steps.reduce((a, s) => a + (s.codAmount ?? 0), 0);
  const name = last.user.name;
  return (
    <section className="ui-alert ui-alert-error mb-5" aria-labelledby={`late-${last.id}`}>
      <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <h2 id={`late-${last.id}`} className="font-semibold">{t("lateTitle", { name })}</h2>
        <p className="mt-0.5 font-normal">{t("lateHint")}</p>
        <div className="mt-3 grid gap-3 text-sm font-normal sm:grid-cols-2">
          <div className="flex flex-col rounded-xl bg-white p-4 ring-1 ring-slate-900/10">
            <h3 className="mb-2 text-[13px] text-slate-600">{t("lateDriver", { name })}</h3>
            <div className="mb-4 space-y-3">
              {steps.map((s) => (
                <div key={s.id}>
                  <LateStepLines step={s} t={t} ts={ts} tr={tr} tc={tc} locale={locale} />
                  <div className="mt-0.5 text-xs text-slate-500">{t("lateTimes", { made: fmtDateTime(s.madeAt, locale), arrived: fmtDateTime(s.createdAt, locale) })}</div>
                </div>
              ))}
            </div>
            <ActionForm action={settleLateStepAction} className="mt-auto grid gap-2">
              <input type="hidden" name="id" value={last.id} />
              <input type="hidden" name="decision" value="DRIVER" />
              <SubmitButton>{t("lateKeepDriver")}</SubmitButton>
              <p className="text-xs text-slate-600">{last.toStatus === "DELIVERED" && collected !== codAmount ? t("lateKeepDriverCod", { amount: formatMDL(collected) }) : t("lateKeepDriverHint")}{moves && ` ${t("lateKeepDriverMoves", { name })}`}{compensation > 0 && ` ${t("undoCompensation", { amount: formatMDL(compensation) })}`}</p>
            </ActionForm>
          </div>
          <div className="flex flex-col rounded-xl bg-white p-4 ring-1 ring-slate-900/10">
            <h3 className="mb-2 text-[13px] text-slate-600">{t("lateNow")}</h3>
            <div className="mb-4 space-y-0.5 text-slate-700">{now.map((l, i) => l && <div key={i} className="first:font-semibold first:text-slate-900">{l}</div>)}</div>
            <ActionForm action={settleLateStepAction} className="mt-auto grid gap-2">
              <input type="hidden" name="id" value={last.id} />
              <input type="hidden" name="decision" value="OFFICE" />
              <SubmitButton variant="secondary">{t("lateKeepOffice")}</SubmitButton>
              <p className={cash > 0 ? "text-xs font-medium text-red-700" : "text-xs text-slate-600"}>{cash > 0 ? t("lateKeepOfficeCash", { name, amount: formatMDL(cash) }) : t("lateKeepOfficeHint")}</p>
            </ActionForm>
          </div>
        </div>
      </div>
    </section>
  );
}
