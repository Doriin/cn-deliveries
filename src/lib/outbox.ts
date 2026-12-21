import { canCancel, expired, nextToSend, type StepAnswer, type UnsentStep } from "./unsent";

/** What came back for a send: the server's answer, nothing in time, the server cannot take it now, or the session ended. */
export type Answer = StepAnswer | "none" | "busy" | "signedOut";

/** What became of a step the driver just made. `kept`: it stays on the phone and goes out by itself. */
export type Outcome = { kind: "saved" | "held" | "kept" | "signedOut" } | { kind: "refused"; error: string };

type Phone = {
  disk: { all(): Promise<UnsentStep[]>; /** False when the phone could not keep it. */ put(step: UnsentStep): Promise<boolean>; drop(key: string): Promise<void> };
  post(step: UnsentStep, late: boolean): Promise<Answer>;
  /** What the phone believes; `reachable` asks the server. */
  online(): boolean;
  reachable(): Promise<boolean>;
  now(): number;
  /** How long the driver waits on the screen for an answer, ms. */
  patience: number;
};

export type OutboxState = { steps: UnsentStep[]; sending: boolean; signedOut: boolean };
export const EMPTY: OutboxState = { steps: [], sending: false, signedOut: false };

/**
 * The steps a driver made, until the server has them. Each one is kept on the phone before it is sent and carries the same
 * one-time key every time, so nothing is lost and nothing is recorded twice. With signal the driver gets the answer on the
 * screen; without, the step waits here and goes out as `late` (see `courierStep.ts`), one parcel's steps in their order.
 */
export function createOutbox(phone: Phone) {
  let user = "";
  let all: UnsentStep[] = [];
  /** The driver is still on the screen, waiting for this one's answer: not shown as unsent. */
  const watched = new Set<string>();
  const inFlight = new Set<string>();
  let running: Promise<boolean> | null = null;
  let sending = false;
  let signedOut = false;
  let state = EMPTY;
  const listeners = new Set<() => void>();
  const onAnswer = new Set<(step: UnsentStep, error?: string) => void>();

  const show = () => {
    state = { steps: all.filter((s) => s.user === user && !watched.has(s.key)), sending, signedOut };
    for (const l of listeners) l();
  };
  const save = async (step: UnsentStep) => {
    all = all.map((s) => (s.key === step.key ? step : s));
    show();
    return phone.disk.put(step);
  };
  const remove = async (key: string) => {
    all = all.filter((s) => s.key !== key);
    show();
    await phone.disk.drop(key);
  };

  async function send(step: UnsentStep, late: boolean): Promise<Answer> {
    inFlight.add(step.key);
    try {
      const tried = { ...step, tried: true };
      if (!step.tried) await save(tried);
      const a = await phone.post(tried, late);
      if (a === "signedOut") signedOut = true;
      if (typeof a !== "object") return a;
      signedOut = false;
      if (a.ok) {
        const done: UnsentStep = { ...tried, state: a.held ? "held" : "sent", answeredAt: a.at, photo: null, fields: step.fields.reason ? { reason: step.fields.reason } : {} };
        await save(done);
        if (!watched.has(step.key)) for (const f of onAnswer) f(done);
      } else if (late) {
        await remove(step.key);
        for (const f of onAnswer) f(tried, a.error);
      }
      return a;
    } finally {
      inFlight.delete(step.key);
      show();
    }
  }

  async function sendAll(): Promise<boolean> {
    const skip = new Set<string>();
    const next = () => nextToSend(all, user, new Set([...skip, ...all.filter((s) => inFlight.has(s.key)).map((s) => s.parcel)]));
    if (!next()) return true;
    sending = true;
    show();
    if (!(await phone.reachable())) return false;
    for (let s = next(); s; s = next()) {
      const a = await send(s, true);
      if (a === "signedOut") return false;
      if (typeof a === "object") continue;
      skip.add(s.parcel);
      if (a === "none" && !(await phone.reachable())) return false;
    }
    return skip.size === 0;
  }

  /** Sends everything that waits. False when something still does. */
  function flush(): Promise<boolean> {
    return (running ??= sendAll().finally(() => {
      running = null;
      sending = false;
      show();
    }));
  }

  /** A step the driver just made. */
  async function submit(step: UnsentStep): Promise<Outcome> {
    const outcome = (a: StepAnswer): Outcome => (a.ok ? { kind: a.held ? "held" : "saved" } : { kind: "refused", error: a.error });
    const behind = nextToSend(all.filter((s) => s.parcel === step.parcel), step.user, new Set());
    if (!(await phone.disk.put(step))) {
      const a = await phone.post(step, false);
      return typeof a === "object" ? outcome(a) : a === "signedOut" ? { kind: "signedOut" } : { kind: "refused", error: "saveFailed" };
    }
    if (behind || !phone.online()) {
      all = [...all, step];
      show();
      if (phone.online()) void flush();
      return { kind: "kept" };
    }
    watched.add(step.key);
    all = [...all, step];
    const answer = send(step, false);
    const a = await Promise.race([answer, new Promise<"none">((r) => setTimeout(() => r("none"), phone.patience))]);
    watched.delete(step.key);
    if (typeof a === "object") {
      if (a.ok) show();
      else await remove(step.key);
      return outcome(a);
    }
    show();
    // Refused once the driver has left: it goes again as a late one, so the office gets it.
    void answer.then((late) => typeof late === "object" && !late.ok && flush());
    return { kind: a === "signedOut" ? "signedOut" : "kept" };
  }

  const cancellable = (key: string) => {
    const s = all.find((x) => x.key === key);
    return !!s && !inFlight.has(key) && canCancel(all, s);
  };

  return {
    state: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** Told of every step answered after the driver left its screen; with an error when it can never be recorded. */
    onAnswered(f: (step: UnsentStep, error?: string) => void) {
      onAnswer.add(f);
      return () => void onAnswer.delete(f);
    },
    /** Loads what the phone kept, for the driver who is signed in. */
    async open(who: string) {
      user = who;
      signedOut = false;
      await this.reload();
    },
    /** Another window of the app may have changed it. */
    async reload() {
      if (running || inFlight.size) return;
      const kept = await phone.disk.all();
      if (running || inFlight.size) return;
      const old = new Set(expired(kept, phone.now()));
      // A step just made may not be in what was read.
      const read = new Set(kept.map((s) => s.key));
      all = [...kept.filter((s) => !old.has(s.key)), ...all.filter((s) => watched.has(s.key) && !read.has(s.key))];
      show();
      for (const key of old) await phone.disk.drop(key);
    },
    submit,
    flush,
    cancellable,
    /** Takes a step back. False when it may already have left the phone. */
    cancel(key: string): boolean {
      if (!cancellable(key)) return false;
      void remove(key);
      return true;
    },
    /** A saved step was undone on the server: no screen should show it any more. */
    forget(parcel: string) {
      for (const s of all) if (s.parcel === parcel && s.state !== "unsent") void remove(s.key);
    },
  };
}
