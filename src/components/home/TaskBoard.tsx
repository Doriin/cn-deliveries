"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck } from "lucide-react";

export type TaskGroup = { key: string; label: string; bad?: boolean; rows: ReactNode[]; /** One button for the whole group. */ action?: ReactNode };

/** Rows of each group under "All"; the rest open with the group's own tab. One more row is shown rather than announced. */
const FIRST = 3;

/** What needs the office now, one kind at a time or all together. The chosen tab stays while the page refreshes itself. */
export function TaskBoard({ groups }: { groups: TaskGroup[] }) {
  const t = useTranslations("home");
  const [tab, setTab] = useState("all");
  const total = groups.reduce((a, g) => a + g.rows.length, 0);
  const chosen = groups.find((g) => g.key === tab);
  return (
    <section className="hm-card hm-todo" aria-labelledby="hm-todo">
      <h2 id="hm-todo" className="hm-h">{t("todo")}</h2>
      {total === 0 ? (
        <p className="hm-calm"><CircleCheck size={18} aria-hidden />{t("todoEmpty")}</p>
      ) : (
        <>
          <div className="ui-tabs" role="group" aria-labelledby="hm-todo">
            <button type="button" className="ui-tab" aria-pressed={!chosen} onClick={() => setTab("all")}>{t("group.all")}<i>{total}</i></button>
            {groups.map((g) => (
              <button key={g.key} type="button" className="ui-tab" aria-pressed={g === chosen} onClick={() => setTab(g.key)}>{g.label}<i data-tone={g.bad ? "bad" : undefined}>{g.rows.length}</i></button>
            ))}
          </div>
          {(chosen ? [chosen] : groups).map((g) => {
            const rows = chosen || g.rows.length <= FIRST + 1 ? g.rows : g.rows.slice(0, FIRST);
            return (
              <div key={g.key} className="hm-group">
                {(!chosen || g.action) && <h3>{!chosen && g.label}{g.action}</h3>}
                <ul>{rows}</ul>
                {rows.length < g.rows.length && <button type="button" className="hm-more" onClick={() => setTab(g.key)}>{t("showAll", { count: g.rows.length })}</button>}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
