import { BackLink } from "./BackLink";

const rows = (n: number) => Array.from({ length: n }, (_, i) => <li key={i} className="cr-row"><div><i className="cr-wait" /><i className="cr-wait" data-short /></div></li>);

/** A tab while it loads: its own title and empty rows, in the places the real ones take. */
export function TabSkeleton({ title }: { title: string }) {
  return (
    <div aria-busy="true">
      <header className="cr-top">
        <h1>{title}</h1>
        <p><i className="cr-wait" data-on-blue /></p>
      </header>
      <ul className="cr-list">{rows(5)}</ul>
    </div>
  );
}

/** A screen opened from a tab while it loads: the top with its back arrow, then the shape of what comes. */
export function SubSkeleton({ title, backLabel, kind }: { title: string; backLabel: string; kind: "parcel" | "stop" | "list" }) {
  return (
    <div aria-busy="true">
      <header className="cr-top" data-sub>
        <BackLink href={null} label={backLabel} />
        <h1>{title}</h1>
      </header>
      {kind !== "list" && (
        <div className="cr-place">
          <i className="cr-wait" data-big />
          <i className="cr-wait" data-short />
          <div className="cr-two">
            <i className="cr-wait" data-btn />
            <i className="cr-wait" data-btn />
          </div>
        </div>
      )}
      {kind === "parcel" ? (
        <>
          <dl className="cr-dl">
            {[0, 1, 2, 3].map((i) => <div key={i}><dt><i className="cr-wait" data-short /></dt><dd><i className="cr-wait" data-short /></dd></div>)}
          </dl>
          <div className="cr-bar">
            <i className="cr-wait" data-btn />
            <i className="cr-wait" data-btn />
          </div>
        </>
      ) : (
        <ul className="cr-list">{rows(kind === "stop" ? 3 : 6)}</ul>
      )}
    </div>
  );
}
