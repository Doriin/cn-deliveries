import type { ReactNode } from "react";
import { BackLink } from "./BackLink";

/** The top of a tab: its title and one line about what is left there. */
export function TabTop({ title, sub }: { title: ReactNode; sub?: ReactNode }) {
  return (
    <header className="cr-top">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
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
