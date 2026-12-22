"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, ChevronRight, Signature } from "lucide-react";
import type { ShipmentStatus } from "@prisma/client";
import { courierUndo } from "@/app/actions/courierUndo";
import { PhotoInput } from "@/components/PhotoInput";
import { SignaturePad } from "@/components/SignaturePad";
import { PARCEL_CHANGED, useErrorText } from "@/components/courier/guard";
import { reloadUnderSheet } from "@/components/courier/history";
import { outbox, sendNow } from "@/components/courier/outbox";
import { toKept } from "@/components/courier/phoneDb";
import { Sheet } from "@/components/courier/Sheet";
import { SignFields, useMissing, type Signed } from "@/components/courier/SignFields";
import { useParcelDraft } from "@/components/courier/useParcelDraft";
import { Spinner } from "@/components/ui";
import { CASH_METHODS, courierSection, laterDays } from "@/lib/courier";
import { COURIER_UNDO } from "@/lib/corrections";
import { calendarDate, todayMD } from "@/lib/dates";
import { baniToInput, formatMDL, parseMDL } from "@/lib/money";
import type { Outcome } from "@/lib/outbox";
import type { ParcelFields } from "@/lib/parcelDraft";
import { FAILURE_REASONS, HOLD_REASONS, REFUSAL_REASONS } from "@/lib/status";
import { WITHOUT_SIGNAL, type UnsentStep } from "@/lib/unsent";
import { vibrate } from "@/lib/vibrate";
import { leaveFor } from "../../BackLink";

type Fields = { photo?: File | null } & Record<string, string | File | null | undefined>;
/** The sheet on screen: delivering, why it cannot be delivered and its details, or the other steps of a parcel. */
type View = "money" | "proof" | "giveBack" | "cant" | "refuse" | "later" | "failed" | "others" | "hold";

const METHODS = ["CASH_RECEIPT", "CASH_NO_RECEIPT", "CARD", "TRANSFER"] as const;
/** The payment method the courier used last, kept on the phone. */
const METHOD_KEY = "cr-method";

type MoneyValue = ParcelFields["money"];
type ProofValue = ParcelFields["proof"];
type ExplainValue = { reason?: string | null; note: string; photo: File | null };

export type ParcelProps = {
  id: string;
  /** The parcel's last step: what is filled in belongs to it. */
  step: string;
  /** The driver signed in. */
  user: string;
  /** The parcel's status on this screen. */
  status: ShipmentStatus;
  primary: ShipmentStatus;
  others: ShipmentStatus[];
  /** What there is to collect, bani. */
  cod: number;
  /** Offered as the name of who takes the parcel: the recipient, or for a return whoever signed last for its client. */
  receiver: string;
  /** Names the parcel in the message that confirms a step. */
  address: string;
  /** The list the driver goes back to once a step is saved. */
  home: string;
};

/**
 * The buttons at the bottom of a parcel and the sheets they open. What is filled in stays on the phone until it is saved. A
 * step that closes the visit works without signal: it waits on the phone and goes out by itself (`outbox.ts`). Give it a `key`
 * of step and `cod`. `onBusy`: true from the tap until the step is refused or the driver has left.
 */
export function ParcelActions({ id, step: lastStep, user, status, primary, others, cod, receiver, address, home, onBusy }: ParcelProps & { onBusy: (busy: boolean) => void }) {
  const t = useTranslations("courier");
  const errorText = useErrorText();
  const router = useRouter();
  const delivering = courierSection(status) === "deliver";
  const [pending, setPending] = useState(false);
  const [view, setView] = useState<View>("money");
  const [open, setOpen] = useState(false);
  const openNow = useRef(open);
  openNow.current = open;
  const [error, setError] = useState<string | null>(null);
  /** The row tapped in a list, which keeps its spinner while saving. */
  const [picked, setPicked] = useState<string | null>(null);
  const draft = useParcelDraft({ parcel: id, user, step: lastStep, cod }, {
    money: { amount: baniToInput(cod), method: METHODS[0], receiptNo: "" },
    proof: { receivedBy: receiver, photo: null, signing: false, signature: null },
    failed: { note: "", photo: null },
    hold: { reason: null, note: "", photo: null },
  });
  const { money, proof, failed, hold } = draft.fields;
  /** From the tap until the answer: a save that works leaves this screen. */
  const saving = useRef(false);

  useEffect(() => {
    const method = localStorage.getItem(METHOD_KEY);
    if (method && (METHODS as readonly string[]).includes(method)) draft.change({ money: { ...money, method } }, true);
    // Once, before the driver sees the choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** `undo`: what takes the step back, for a reason tapped by mistake. */
  const said = (undo: (() => Promise<{ error?: string }>) | false) =>
    undo
      ? {
          duration: 10_000,
          action: {
            label: t("undo"),
            onClick: async () => {
              const r = await undo().catch(() => ({ error: "saveFailed" }));
              if (r.error) toast.error(errorText(r.error));
              else toast.success(t("undone"));
            },
          },
        }
      : undefined;

  const done = (made: UnsentStep, r: Outcome) => {
    const mistake = COURIER_UNDO.includes(made.to);
    if (r.kind === "signedOut") return location.assign("/login");
    if (r.kind === "refused") {
      saving.current = false;
      setPending(false);
      setPicked(null);
      onBusy(false);
      if (r.error === "alreadySaved") draft.renewKey();
      if (PARCEL_CHANGED.includes(r.error)) {
        toast.error(errorText(r.error));
        setOpen(false);
        reloadUnderSheet(router);
      } else if (openNow.current) setError(r.error);
      else toast.error(errorText(r.error));
      return;
    }
    vibrate();
    if (r.kind === "kept") {
      const undo = async () => (outbox.cancel(made.key) ? {} : { error: "undoTooLate" });
      toast(t("kept", { address }), said(mistake && outbox.cancellable(made.key) && undo));
      // Its place is on a list the app still holds; opened straight from a link, the parcel itself says it.
      if (!leaveFor(router, home, false)) {
        setOpen(false);
        onBusy(false);
      }
      return;
    }
    draft.forget();
    if (r.kind === "held") toast.warning(t("checkingToast", { address }), { duration: 10_000 });
    else {
      const undo = async () => {
        const u = await courierUndo(id);
        if (!u.error) outbox.forget(id);
        router.refresh();
        return u;
      };
      toast.success(t(`done.${made.to}`, { address }), said(mistake && undo));
    }
    leaveFor(router, home);
  };

  const go = (v: View) => {
    setView(v);
    setError(null);
    setPicked(null);
  };
  const show = (v: View) => {
    go(v);
    setOpen(true);
  };
  const send = async (to: ShipmentStatus, { photo, ...fields }: Fields = {}, row?: string) => {
    if (saving.current) return;
    saving.current = true;
    onBusy(true);
    setPending(true);
    setError(null);
    setPicked(row ?? null);
    const cash = to === "DELIVERED" && cod > 0 && (CASH_METHODS as readonly string[]).includes(money.method);
    const made: UnsentStep = {
      key: draft.sendKey(), user, parcel: id, to, seen: status, label: address, madeAt: Date.now(),
      fields: Object.fromEntries(Object.entries(fields).filter((e): e is [string, string] => !!e[1])),
      cash: cash ? parseMDL(money.amount) ?? 0 : 0, photo: null, tried: false, state: "unsent", answeredAt: null,
    };
    let r: Outcome;
    try {
      made.photo = await toKept(photo ?? null);
      r = await (WITHOUT_SIGNAL.includes(to) ? outbox.submit(made) : sendNow(made));
    } catch {
      r = { kind: "refused", error: "saveFailed" };
    }
    done(made, r);
  };
  const step = (to: ShipmentStatus) => (to === "ON_HOLD" ? show("hold") : to === "POSTPONED" ? show("later") : to === "RETURNED" ? show("giveBack") : send(to, {}, `action.${to}`));
  const deliver = () =>
    send("DELIVERED", {
      receivedBy: proof.receivedBy.trim(),
      photo: proof.photo,
      signature: proof.signature,
      codSeen: String(cod),
      ...(cod > 0 && { codAmount: money.amount, codMethod: money.method, receiptNo: money.method === "CASH_RECEIPT" ? money.receiptNo : null }),
    });

  const back: Partial<Record<View, View>> = {
    proof: cod > 0 ? "money" : undefined, refuse: "cant", failed: "cant", later: delivering ? "cant" : "others", hold: others.length > 1 ? "others" : undefined,
    giveBack: primary !== "RETURNED" && others.length > 1 ? "others" : undefined,
  };
  const title: Record<View, string> = {
    money: t("howPaid"), proof: t("whoReceived"), giveBack: t("signReturn", { count: 1 }), cant: t("cantTitle"), refuse: t("refuseTitle"), later: t("laterTitle"), failed: t("failedTitle"), others: t("othersTitle"), hold: t("holdTitle"),
  };
  const err = error && errorText(error);
  const body: Record<View, () => ReactNode> = {
    money: () => (
      <Money
        cod={cod}
        value={money}
        onChange={(money) => draft.change({ money })}
        onDone={() => {
          localStorage.setItem(METHOD_KEY, money.method);
          go("proof");
        }}
      />
    ),
    proof: () => <Proof cod={cod} money={money} value={proof} onChange={(proof) => draft.change({ proof })} pending={pending} error={err} onDone={deliver} />,
    giveBack: () => (
      <GiveBack
        value={proof}
        onChange={(v) => draft.change({ proof: { ...proof, ...v } })}
        pending={pending}
        error={err}
        onDone={() => send("RETURNED", { receivedBy: proof.receivedBy.trim(), signature: proof.signature })}
      />
    ),
    cant: () => (
      <Choices
        pending={pending}
        picked={picked}
        error={err}
        rows={[
          ...FAILURE_REASONS.filter((r) => r !== "OTHER" && (r !== "NO_MONEY" || cod > 0)).map((r) => ({ key: r, label: t(`cant.${r}`), run: () => send("FAILED_ATTEMPT", { reason: r }, r) })),
          { key: "later", label: t("cant.later"), run: () => go("later"), more: true },
          { key: "refused", label: t("cant.refused"), run: () => go("refuse"), more: true },
          { key: "other", label: t("cant.other"), run: () => go("failed"), more: true },
          { key: "toDepot", label: t("cant.toDepot"), run: () => send("AT_WAREHOUSE", {}, "toDepot"), apart: true },
        ]}
      />
    ),
    refuse: () => <Choices pending={pending} picked={picked} error={err} rows={REFUSAL_REASONS.map((r) => ({ key: r, label: t(`refusal.${r}`), run: () => send("REFUSED", { reason: r }, r) }))} />,
    later: () => <Later pending={pending} picked={picked} error={err} onPick={(day, row) => send("POSTPONED", { newDate: day }, row)} />,
    failed: () => <Explain value={failed} onChange={(v) => draft.change({ failed: { note: v.note, photo: v.photo } })} pending={pending} error={err} onDone={(f) => send("FAILED_ATTEMPT", { reason: "OTHER", ...f })} />,
    others: () => (
      <Choices
        pending={pending}
        picked={picked}
        error={err}
        rows={others.map((s) => ({ key: `action.${s}`, label: t(`action.${s}`), run: () => step(s), more: s === "ON_HOLD" || s === "POSTPONED" || s === "RETURNED" }))}
      />
    ),
    hold: () => <Explain value={hold} onChange={(v) => draft.change({ hold: { ...hold, ...v } })} pending={pending} error={err} reasons={HOLD_REASONS} onDone={(f) => send("ON_HOLD", f)} />,
  };

  return (
    <>
      {draft.restored && <p className="cr-hint cr-pad" role="status">{t("draftKept")}</p>}
      <div className="cr-bar">
        {delivering ? (
          <button type="button" className="cr-btn" disabled={pending} onClick={() => show("cant")}>{t("cantDeliver")}</button>
        ) : others.length > 0 && (
          <button type="button" className="cr-btn" disabled={pending} onClick={() => (others.length === 1 ? step(others[0]!) : show("others"))}>
            {t(others.length === 1 ? "problem" : "others")}
          </button>
        )}
        <button type="button" className="cr-btn" data-go disabled={pending} aria-busy={pending} onClick={() => (delivering ? show(cod > 0 ? "money" : "proof") : primary === "RETURNED" ? show("giveBack") : send(primary))}>
          {pending && !open && <Spinner className="h-5 w-5" />}
          {t(`action.${primary}`)}
        </button>
      </div>
      <Sheet
        open={open}
        onOpenChange={(o) => !pending && setOpen(o)}
        locked={pending}
        title={title[view]}
        closeLabel={t("close")}
        leading={back[view] && <button type="button" aria-label={t("back")} disabled={pending} onClick={() => go(back[view]!)} className="cr-ib"><ArrowLeft aria-hidden /></button>}
      >
        <div key={view} className="cr-step">{body[view]()}</div>
      </Sheet>
    </>
  );
}

type Row = { key: string; label: string; sub?: string; run: () => void; /** Opens another step. */ more?: boolean; /** Set apart from the rows above it. */ apart?: boolean };

/** A list of answers; the tapped one keeps its strength and a spinner while it is saved. */
function Choices({ rows, pending, picked, error }: { rows: Row[]; pending: boolean; picked: string | null; error?: string | null }) {
  return (
    <>
      <ul className="cr-list cr-choices">
        {rows.map((r) => (
          <li key={r.key} data-apart={r.apart || undefined}>
            <button type="button" className="cr-row" disabled={pending} data-picked={(pending && picked === r.key) || undefined} onClick={r.run}>
              <div>
                <b>{r.label}</b>
                {r.sub && <small>{r.sub}</small>}
              </div>
              {pending && picked === r.key ? <Spinner className="h-5 w-5" /> : r.more && <ChevronRight aria-hidden className="cr-more" />}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="cr-error cr-sheet-error" role="alert">{error}</p>}
    </>
  );
}

function Go({ pending, disabled, children }: { pending?: boolean; disabled?: boolean; children: ReactNode }) {
  return (
    <button className="cr-btn" data-go disabled={pending || disabled} aria-busy={pending}>
      {pending && <Spinner className="h-5 w-5" />}
      {children}
    </button>
  );
}

const submit = (run: () => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  run();
};

/** What the recipient paid. The amount must be exactly what is due. */
function Money({ cod, value, onChange, onDone }: { cod: number; value: MoneyValue; onChange: (v: MoneyValue) => void; onDone: () => void }) {
  const t = useTranslations("courier");
  /** What is wrong, and in which field. */
  const [problem, setProblem] = useState<{ field: "amount" | "receipt"; text: string } | null>(null);
  const receipt = value.method === "CASH_RECEIPT";
  const check = () => {
    const amount = parseMDL(value.amount);
    if (amount === null || amount <= 0) return { field: "amount" as const, text: t("err.invalidAmount") };
    if (amount > cod) return { field: "amount" as const, text: t("amountTooBig", { amount: formatMDL(cod) }) };
    if (amount < cod) return { field: "amount" as const, text: t("amountTooSmall", { amount: formatMDL(cod) }) };
    if (receipt && !value.receiptNo.trim()) return { field: "receipt" as const, text: t("err.receiptRequired") };
    return null;
  };
  const change = (v: Partial<MoneyValue>) => {
    setProblem(null);
    onChange({ ...value, ...v });
  };
  return (
    <form className="cr-form" noValidate onSubmit={submit(() => { const p = check(); if (p) setProblem(p); else onDone(); })}>
      <div className="cr-pair" data-one={!receipt || undefined}>
        <label>
          <span>{t("amountCollected")}</span>
          <input className="cr-input" data-big inputMode="decimal" autoComplete="off" enterKeyHint="done" value={value.amount} aria-invalid={problem?.field === "amount"} onChange={(e) => change({ amount: e.target.value })} />
        </label>
        {receipt && (
          <label>
            <span>{t("receiptNo")}</span>
            <input className="cr-input" data-big inputMode="numeric" autoComplete="off" enterKeyHint="done" value={value.receiptNo} aria-invalid={problem?.field === "receipt"} onChange={(e) => change({ receiptNo: e.target.value })} />
          </label>
        )}
      </div>
      <div className="cr-opts" role="radiogroup" aria-label={t("howPaid")}>
        {METHODS.map((m) => (
          <label key={m} className="cr-opt">
            <input type="radio" name="method" value={m} checked={value.method === m} onChange={() => change({ method: m })} />
            <span>{t(`method.${m}`)}</span>
          </label>
        ))}
      </div>
      {problem && <p className="cr-error" role="alert">{problem.text}</p>}
      <Go>{t("continue")}</Go>
    </form>
  );
}

/** Who received the parcel, with a photo or their signature. The amount collected is shown again before it is saved. */
function Proof({ cod, money, value, onChange, pending, error, onDone }: {
  cod: number; money: MoneyValue; value: ProofValue; onChange: (v: ProofValue) => void; pending: boolean; error?: string | null; onDone: () => void;
}) {
  const t = useTranslations("courier");
  const set = (v: Partial<ProofValue>) => onChange({ ...value, ...v });
  const missing = !value.receivedBy.trim() ? t("needName") : !value.photo && !value.signature ? t("needProof") : null;
  return (
    <form className="cr-form" noValidate onSubmit={submit(() => !missing && onDone())}>
      {cod > 0 && (
        <dl className="cr-dl" data-flat>
          <div data-sum><dt>{t("collected")}</dt><dd>{formatMDL(parseMDL(money.amount) ?? cod)}</dd></div>
          <div><dt>{t("paidBy")}</dt><dd>{[t(`method.${money.method}`), money.method === "CASH_RECEIPT" && money.receiptNo.trim()].filter(Boolean).join(", ")}</dd></div>
        </dl>
      )}
      <label>
        <span>{t("receivedBy")}</span>
        <input className="cr-input" value={value.receivedBy} onChange={(e) => set({ receivedBy: e.target.value })} readOnly={pending} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
      </label>
      <div className="cr-opts">
        <PhotoInput value={value.photo} onChange={(photo) => set({ photo })} label={t("takePhoto")} retakeLabel={t("retake")} />
        <button type="button" className="cr-tile" aria-pressed={value.signing} disabled={pending} onClick={() => set({ signing: !value.signing, signature: value.signing ? null : value.signature })}>
          <Signature aria-hidden />{t("signature")}
        </button>
      </div>
      {value.signing && <SignaturePad initial={value.signature} onChange={(signature) => set({ signature })} clearLabel={t("clear")} hint={t("signHere")} />}
      {error && <p className="cr-error" role="alert">{error}</p>}
      <Go pending={pending} disabled={!!missing}>{t("action.DELIVERED")}</Go>
      {missing && <p className="cr-hint" aria-live="polite">{missing}</p>}
    </form>
  );
}

/** The client who gets a parcel back: their name and signature. */
function GiveBack({ value, onChange, pending, error, onDone }: { value: Signed; onChange: (v: Signed) => void; pending: boolean; error?: string | null; onDone: () => void }) {
  const t = useTranslations("courier");
  const missing = useMissing()(value);
  return (
    <form className="cr-form" noValidate onSubmit={submit(() => !missing && onDone())}>
      <SignFields value={value} onChange={onChange} pending={pending} />
      {error && <p className="cr-error" role="alert">{error}</p>}
      <Go pending={pending} disabled={!!missing}>{t("action.RETURNED")}</Go>
      {missing && <p className="cr-hint" aria-live="polite">{missing}</p>}
    </form>
  );
}

/** Tomorrow and the next working day in one tap, any other day from the calendar. */
function Later({ pending, picked, error, onPick }: { pending: boolean; picked: string | null; error?: string | null; onPick: (day: string, row: string) => void }) {
  const t = useTranslations("courier");
  const locale = useLocale();
  const [other, setOther] = useState(false);
  const [day, setDay] = useState("");
  const [problem, setProblem] = useState(false);
  const [tomorrow, next] = laterDays(todayMD());
  const name = (d: string, o: Intl.DateTimeFormatOptions) => calendarDate(d).toLocaleDateString(locale === "en" ? "en-GB" : locale, { timeZone: "UTC", ...o });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (other) {
    return (
      <form className="cr-form" noValidate onSubmit={submit(() => (day >= tomorrow ? onPick(day, "other") : setProblem(true)))}>
        <input className="cr-input" type="date" aria-label={t("laterTitle")} min={tomorrow} value={day} readOnly={pending} onChange={(e) => { setProblem(false); setDay(e.target.value); }} />
        {(problem || error) && <p className="cr-error" role="alert">{problem ? t("pickDay") : error}</p>}
        <Go pending={pending}>{t("laterSave")}</Go>
      </form>
    );
  }
  return (
    <Choices
      pending={pending}
      picked={picked}
      error={error}
      rows={[
        { key: "tomorrow", label: t("tomorrow"), sub: name(tomorrow, { weekday: "long", day: "numeric", month: "long" }), run: () => onPick(tomorrow, "tomorrow") },
        { key: "next", label: cap(name(next, { weekday: "long" })), sub: name(next, { day: "numeric", month: "long" }), run: () => onPick(next, "next") },
        { key: "other", label: t("otherDay"), run: () => setOther(true), more: true },
      ]}
    />
  );
}

/** A reason in the courier's own words, with a photo if it helps. */
function Explain({ value, onChange, reasons, pending, error, onDone }: {
  value: ExplainValue; onChange: (v: ExplainValue) => void; reasons?: readonly string[]; pending: boolean; error?: string | null; onDone: (f: Fields) => void;
}) {
  const t = useTranslations("courier");
  const tr = useTranslations("reason");
  const [problem, setProblem] = useState<string | null>(null);
  const set = (v: Partial<ExplainValue>) => onChange({ ...value, ...v });
  return (
    <form
      className="cr-form"
      noValidate
      onChange={() => setProblem(null)}
      onSubmit={submit(() => {
        const note = value.note.trim();
        if (reasons && !value.reason) return setProblem(t("pickProblem"));
        if (!reasons && !note) return setProblem(t("writeNote"));
        onDone({ ...(reasons && { reason: value.reason }), note, photo: value.photo });
      })}
    >
      {reasons && (
        <div className="cr-opts" role="radiogroup" aria-label={t("holdTitle")}>
          {reasons.map((r) => (
            <label key={r} className="cr-opt">
              <input type="radio" name="reason" value={r} checked={value.reason === r} onChange={() => set({ reason: r })} />
              <span>{tr(r)}</span>
            </label>
          ))}
        </div>
      )}
      <label>
        <span>{t(reasons ? "noteOptional" : "note")}</span>
        <input className="cr-input" name="note" value={value.note} onChange={(e) => set({ note: e.target.value })} readOnly={pending} autoComplete="off" enterKeyHint="done" maxLength={300} />
      </label>
      <PhotoInput value={value.photo} onChange={(photo) => set({ photo })} label={t("photoOptional")} retakeLabel={t("retake")} />
      {(problem || error) && <p className="cr-error" role="alert">{problem ?? error}</p>}
      <Go pending={pending}>{t("save")}</Go>
    </form>
  );
}
