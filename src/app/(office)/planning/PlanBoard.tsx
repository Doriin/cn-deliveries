"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronDown, GripVertical, Sparkles } from "lucide-react";
import { savePlan, type PlanSaved } from "@/app/actions/planning";
import { formatKg, formatMDL } from "@/lib/money";
import { groupByPlace, planMoves, type PlanGroup, type PlanParcel } from "@/lib/planning";
import { Alert, Button, Spinner, cx } from "@/components/ui";

export type BoardCourier = { id: string; name: string; off: boolean; inactive: boolean };

/** Column key of the parcels with no courier. */
const NONE = "";
type Drag = { ids: string[]; from: string; label: string; x: number; y: number };

/**
 * The opened day of the planning board: a column of parcels with no courier and one per courier. Parcels move by
 * dragging a place (or one parcel) to another column, or with "Mută la". Nothing is saved until "Salvează planul".
 */
export function PlanBoard({ columns, parcels, busy, proposal, warnings }: {
  columns: BoardCourier[];
  parcels: PlanParcel[];
  busy: Record<string, number>;
  proposal: Record<string, string>;
  warnings: { name: string; count: number }[];
}) {
  const t = useTranslations("planning");
  const te = useTranslations("errors");
  const router = useRouter();
  const initial = useMemo(() => Object.fromEntries(parcels.map((p) => [p.id, p.courierId])), [parcels]);
  const [board, setBoard] = useState<Record<string, string | null>>(initial);
  const [proposed, setProposed] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const scroller = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);

  const moves = planMoves(parcels, board);
  const dirty = moves.length > 0;
  const canPropose = parcels.some((p) => board[p.id] === null && proposal[p.id]);
  const names = new Map(columns.map((c) => [c.id, c.name]));

  // Leaving with changes not saved asks first: closing the tab, and links on the page or in the menu.
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a || a.getAttribute("target") === "_blank" || e.defaultPrevented) return;
      if (!window.confirm(t("leaveWarn"))) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty, t]);
  useEffect(() => () => stop.current?.(), []);

  const move = (ids: string[], to: string) => {
    const courier = to === NONE ? null : to;
    setBoard((b) => ({ ...b, ...Object.fromEntries(ids.map((id) => [id, courier])) }));
    setProposed((s) => new Set([...s].filter((id) => !ids.includes(id))));
  };

  const propose = () => {
    const ids = parcels.filter((p) => board[p.id] === null && proposal[p.id]).map((p) => p.id);
    setBoard((b) => ({ ...b, ...Object.fromEntries(ids.map((id) => [id, proposal[id]!])) }));
    setProposed((s) => new Set([...s, ...ids]));
    toast.success(t("autoDone", { count: ids.length }));
  };

  const discard = () => {
    setBoard(initial);
    setProposed(new Set());
  };

  const save = () =>
    startSaving(async () => {
      const r: PlanSaved = await savePlan(moves).catch(() => ({ error: "notSent" }));
      if (r.error) {
        toast.error(te.has(r.error) ? te(r.error) : te("notSent"));
        return;
      }
      toast.success(t("saved", { count: r.moved ?? 0 }));
      if (r.skipped?.length) toast.warning(`${t("skipped")} ${r.skipped.join(", ")}`, { duration: 12_000 });
      setProposed(new Set());
      router.refresh();
    });

  /** Drags the given parcels; dropping them on another column moves them there. Escape cancels. */
  const startDrag = (ids: string[], from: string, label: string) => (e: ReactPointerEvent) => {
    if (e.button !== 0 || stop.current || saving) return;
    e.preventDefault();
    let target: string | null = null;
    let edge = 0;
    const at = (x: number, y: number) => {
      const col = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-col]");
      target = col ? col.dataset.col! : null;
      setOver(target);
      setDrag({ ids, from, label, x, y });
      // Near the sides of the board it scrolls, so far columns can be reached.
      const box = scroller.current?.getBoundingClientRect();
      edge = box ? (x > box.right - 56 ? 1 : x < box.left + 56 ? -1 : 0) : 0;
    };
    const timer = window.setInterval(() => edge && scroller.current?.scrollBy({ left: edge * 24 }), 16);
    const onMove = (ev: PointerEvent) => at(ev.clientX, ev.clientY);
    const end = (drop: boolean) => {
      window.clearInterval(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      stop.current = null;
      setDrag(null);
      setOver(null);
      if (drop && target !== null && target !== from) move(ids, target);
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && end(false);
    stop.current = () => end(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    at(e.clientX, e.clientY);
  };

  const placeName = (g: Pick<PlanGroup, "label">) => g.label || t("noLocality");
  /** Pickups and returns say what the courier does there; a locality is a delivery. */
  const taskWord = (g: Pick<PlanGroup, "task">) => (g.task === "pickup" ? t("pickup") : g.task === "return" ? t("return") : null);

  const moveTo = (ids: string[], from: string, label: string) => (
    <select
      className="pl-move"
      value="-"
      aria-label={`${t("moveTo")} ${label}`}
      disabled={saving}
      onChange={(e) => e.target.value !== "-" && move(ids, e.target.value)}
    >
      <option value="-">{t("moveTo")}</option>
      {from !== NONE && <option value={NONE}>{t("noCourier")}</option>}
      {columns.filter((c) => c.id !== from && !c.inactive).map((c) => (
        <option key={c.id} value={c.id}>{c.off ? `${c.name} · ${t("off")}` : c.name}</option>
      ))}
    </select>
  );

  const column = (key: string, title: string, c?: BoardCourier) => {
    const mine = parcels.filter((p) => (board[p.id] ?? NONE) === key);
    const groups = groupByPlace(mine);
    const kg = mine.reduce((a, p) => a + p.weightGrams, 0);
    const cod = mine.reduce((a, p) => a + p.codLeft, 0);
    const started = c ? busy[c.id] ?? 0 : 0;
    return (
      <section
        key={key || "none"}
        className="pl-col"
        data-col={key}
        data-kind={key === NONE ? "none" : undefined}
        data-over={(drag && over === key && drag.from !== key) || undefined}
        data-dim={c?.off || c?.inactive || undefined}
        aria-label={title}
      >
        <header className="pl-col-head">
          <div className="pl-col-name">
            <span>{title}</span>
            {c?.off && <span className="pl-pill" data-tone="off">{t("off")}</span>}
            {c?.inactive && <span className="pl-pill" data-tone="off">{t("inactive")}</span>}
          </div>
          <div className="pl-col-sum">
            {t("parcels", { count: mine.length })}
            {kg > 0 && ` · ${formatKg(kg)}`}
            {cod > 0 && ` · ${formatMDL(cod)}`}
          </div>
          {started > 0 && <div className="pl-col-busy" title={t("busyHint")}>+ {t("busy", { count: started })}</div>}
        </header>
        <div className="pl-col-body">
          {groups.map((g) => {
            const ids = g.parcels.map((p) => p.id);
            const id = `${key}|${g.place}`;
            const isOpen = open.has(id);
            const label = placeName(g);
            const isProposed = key !== NONE && ids.some((x) => proposed.has(x));
            return (
              <div key={g.place} className="pl-group" data-proposed={isProposed || undefined} data-dragging={(drag && drag.ids.join() === ids.join()) || undefined}>
                <div className="pl-group-row">
                  <button type="button" className="pl-grip" aria-label={label} onPointerDown={startDrag(ids, key, `${label} · ${g.parcels.length}`)} tabIndex={-1}>
                    <GripVertical aria-hidden />
                  </button>
                  <button type="button" className="pl-group-main" aria-expanded={isOpen} onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })}>
                    <span className="pl-group-name">{label}</span>
                    <span className="pl-group-sum">
                      {taskWord(g) && <b>{taskWord(g)} · </b>}
                      {t("parcels", { count: g.parcels.length })}
                      {g.weightGrams > 0 && ` · ${formatKg(g.weightGrams)}`}
                      {g.codLeft > 0 && ` · ${formatMDL(g.codLeft)}`}
                      {isProposed && <span className="pl-pill" data-tone="new">{t("proposed")}</span>}
                    </span>
                    <ChevronDown className="pl-chev" aria-hidden data-open={isOpen || undefined} />
                  </button>
                  {moveTo(ids, key, label)}
                </div>
                {isOpen && (
                  <ul className="pl-parcels">
                    {g.parcels.map((p) => (
                      <li key={p.id} className="pl-parcel" data-proposed={(key !== NONE && proposed.has(p.id)) || undefined}>
                        <button type="button" className="pl-grip" aria-label={p.trackingNo} onPointerDown={startDrag([p.id], key, p.trackingNo)} tabIndex={-1}>
                          <GripVertical aria-hidden />
                        </button>
                        <span className="pl-parcel-text">
                          <span className="pl-parcel-name">{p.name}</span>
                          <span className="pl-parcel-addr">{p.address} · {p.trackingNo.split("-").pop()}</span>
                        </span>
                        {moveTo([p.id], key, p.trackingNo)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {!groups.length && <p className="pl-empty">{key === NONE ? t("allAssigned") : t("emptyColumn")}</p>}
        </div>
      </section>
    );
  };

  if (!columns.length && !parcels.length) return <p className="pl-note">{t("nothing")}</p>;

  return (
    <div className={cx("pl-day", drag && "pl-dragging")}>
      {warnings.map((w) => (
        <Alert key={w.name} kind="info">{t("offWarn", { name: w.name, count: w.count })}</Alert>
      ))}
      {!columns.some((c) => !c.off && !c.inactive) && <Alert kind="info">{t("noCouriers")}</Alert>}
      <div className="pl-tools">
        <p className="pl-hint">{t("dragHint")}</p>
        <Button variant="secondary" size="sm" onClick={propose} disabled={!canPropose || saving}>
          <Sparkles className="h-4 w-4" aria-hidden />
          {t("auto")}
        </Button>
      </div>

      <div className="pl-board" ref={scroller}>
        {column(NONE, t("unassigned"))}
        {columns.map((c) => column(c.id, c.name, c))}
      </div>

      {dirty && (
        <div className="pl-bar" role="region" aria-label={t("save")}>
          <span className="pl-bar-count">{t("changes", { count: moves.length })}</span>
          <div className="pl-bar-actions">
            <Button variant="ghost" onClick={discard} disabled={saving}>{t("discard")}</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Spinner />}
              {t("save")}
            </Button>
          </div>
        </div>
      )}

      {drag && (
        <div className="pl-ghost" style={{ transform: `translate(${drag.x + 14}px, ${drag.y + 10}px)` }} aria-hidden>
          {drag.label}
          {over !== null && over !== drag.from && <span> → {over === NONE ? t("noCourier") : names.get(over)}</span>}
        </div>
      )}
    </div>
  );
}
