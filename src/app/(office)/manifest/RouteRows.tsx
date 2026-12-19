"use client";

import { startTransition, useEffect, useOptimistic, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { GripVertical } from "lucide-react";
import { saveRouteOrder } from "@/app/actions/routeOrder";
import { cx } from "@/components/ui";

const TD = "border-b border-slate-300 px-2 py-2.5 align-top";

/** Moves `id` to position `to`. */
function moved(order: string[], id: string, to: number): string[] {
  const rest = order.filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, id);
  return rest;
}

/** The rows of the sheet. The handle moves a stop: by dragging, or with the arrow keys. */
export function RouteRows({ courierId, day, rows }: { courierId: string; day: string; rows: { id: string; address: string; cells: ReactNode }[] }) {
  const t = useTranslations("manifest");
  const [saved, setSaved] = useOptimistic(rows.map((r) => r.id));
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const order = drag?.order ?? saved;
  const byId = new Map(rows.map((r) => [r.id, r]));

  const save = (next: string[]) => {
    if (next.join() === saved.join()) return;
    startTransition(async () => {
      setSaved(next);
      if (!(await saveRouteOrder(courierId, day, next).catch(() => false))) toast.error(t("orderFailed"));
    });
  };

  const onPointerDown = (id: string) => (e: PointerEvent) => {
    if (e.button !== 0 || stop.current) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus();
    let next = saved;
    setDrag({ id, order: next });
    const move = (ev: globalThis.PointerEvent) => {
      const others = [...body.current!.rows].filter((r) => r.dataset.id !== id);
      const to = others.filter((r) => { const b = r.getBoundingClientRect(); return ev.clientY > b.top + b.height / 2; }).length;
      if (next.indexOf(id) === to) return;
      next = moved(next, id, to);
      setDrag({ id, order: next });
      requestAnimationFrame(() => body.current?.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" }));
    };
    const end = (ev?: globalThis.PointerEvent | globalThis.KeyboardEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", cancel);
      stop.current = null;
      setDrag(null);
      if (ev?.type === "pointerup") save(next);
    };
    const cancel = (ev: globalThis.KeyboardEvent) => { if (ev.key === "Escape") end(); };
    stop.current = () => end();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", cancel);
  };

  const onKeyDown = (id: string) => (e: KeyboardEvent) => {
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!by || drag) return;
    e.preventDefault();
    save(moved(saved, id, saved.indexOf(id) + by));
  };

  return (
    <tbody ref={body} className={cx(drag && "select-none")}>
      {order.map((id, i) => {
        const row = byId.get(id);
        return row && (
          <tr key={id} data-id={id} className={cx("scroll-my-24 break-inside-avoid", drag?.id === id && "bg-slate-100")}>
            <td className="no-print w-9 border-b border-slate-300 p-0 align-top">
              <button
                type="button"
                aria-label={t("move", { address: row.address })}
                title={t("move", { address: row.address })}
                onPointerDown={onPointerDown(id)}
                onKeyDown={onKeyDown(id)}
                className={cx("grid h-11 w-9 touch-none place-items-center rounded text-slate-400 hover:text-slate-900", drag ? "cursor-grabbing" : "cursor-grab")}
              >
                <GripVertical aria-hidden className="h-4 w-4" />
              </button>
            </td>
            <td className={TD + " tabular-nums text-slate-600"}>{i + 1}</td>
            {row.cells}
          </tr>
        );
      })}
    </tbody>
  );
}
