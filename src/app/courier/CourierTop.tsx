import type { ReactNode } from "react";
import { BackLink } from "./BackLink";

/** The top of a tab: its title and one line about what is left there. `done`: how much of the day is behind, 0–1. */
export function TabTop({ title, sub, done }: { title: ReactNode; sub?: ReactNode; done?: number }) {
  return (
    <header className="cr-top">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
      {!!done && <span className="cr-done" style={{ width: `${done * 100}%` }} aria-hidden />}
    </header>
  );
}

/** The top of a screen opened from a tab. */
export function SubTop({ title, back, backLabel }: { title: ReactNode; back: string; backLabel: string }) {
  return (
    <header className="cr-top" data-sub>
      <BackLink href={back} label={backLabel} />
      <h1>{title}</h1>
    </header>
  );
}
