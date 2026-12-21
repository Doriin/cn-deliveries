import type { ReactNode } from "react";

/** A list under its own heading, which stays at the top while the list scrolls. */
export function Group({ title, count, hint, children }: { title: ReactNode; count?: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h2 className="cr-gh">{title}{count !== undefined && <span>{count}</span>}</h2>
      {hint && <p className="cr-gnote">{hint}</p>}
      <ul className="cr-list">{children}</ul>
    </section>
  );
}

export function None({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="cr-none">
      <b>{title}</b>
      {hint}
      {children}
    </div>
  );
}
