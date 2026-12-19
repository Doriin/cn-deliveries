import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser, COURIER_APP_ROLES } from "@/lib/auth";
import type { CourierStop } from "@/lib/courierDay";
import { formatKg } from "@/lib/money";
import { getDay } from "../day";
import { BatchButton } from "../BatchButton";
import { HomeRefresh } from "../HomeRefresh";
import { TabTop } from "../CourierTop";
import { address, Group, morePieces, None, tail } from "../parts";

/** At the warehouse: what to load, the returns to take along, what to leave there, and what waits for the office. */
export default async function DepotPage() {
  const user = await requireUser(COURIER_APP_ROLES);
  const [t, ts, tr, { load, returns, unload, left, held }] = await Promise.all([getTranslations("courier"), getTranslations("status"), getTranslations("reason"), getDay(user.id)]);
  const pieces = (list: CourierStop[]) => (morePieces(list) ? ` · ${t("piecesShort", { count: morePieces(list) })}` : "");
  const count = (list: CourierStop[]) => `${list.length}${pieces(list)}`;
  const leftToLoad = left.filter((s) => s.status === "AT_WAREHOUSE");

  const tag = (s: CourierStop) =>
    s.status === "REFUSED" ? t("refused")
    : s.status === "FAILED_ATTEMPT" ? (s.reason === "OTHER" && s.note ? s.note : s.reason ? tr(s.reason) : ts(s.status))
    : s.status === "POSTPONED" && s.inVan ? ts(s.status)
    : s.status === "ON_HOLD" && s.reason ? (s.reason === "OTHER" && s.note ? s.note : tr(s.reason))
    : null;
  const row = (s: CourierStop) => (
    <li key={s.id}>
      <Link href={`/courier/s/${s.id}`} className="cr-row">
        <div>
          {s.status === "RETURNING" ? (
            <>
              <b>{t("returnFor", { client: s.client })}</b>
              <small>{[s.recipientName, s.pieces > 1 && t("piecesShort", { count: s.pieces })].filter(Boolean).join(" · ")}</small>
            </>
          ) : (
            <>
              <b>{s.recipientName}</b>
              <small>{[s.recipientLocality, address(s.recipientAddress), s.pieces > 1 && t("piecesShort", { count: s.pieces })].filter(Boolean).join(" · ")}</small>
            </>
          )}
          {tag(s) && <small className="cr-bad">{tag(s)}</small>}
        </div>
        <em data-quiet>
          <span className="cr-no">{tail(s.trackingNo)}</span>
          {s.weightGrams > 0 && <span>{formatKg(s.weightGrams)}</span>}
        </em>
      </Link>
    </li>
  );

  return (
    <>
      <HomeRefresh />
      <TabTop
        title={t("navDepot")}
        sub={[load.length && t("loadLeft", { count: load.length }), returns.length && t("returnsToTake", { count: returns.length }), unload.length && t("unloadLeft", { count: unload.length })].filter(Boolean).join(", ") || t("nothingAtDepot")}
      />
      {load.length > 0 && (
        <>
          <Group title={t("loadTitle")} count={count(load)}>{load.map(row)}</Group>
          <div className="cr-pad">
            <BatchButton batch="load" ids={load.map((s) => s.id)} done={t("loaded")}>{t("loadAll", { count: load.length }) + pieces(load)}</BatchButton>
          </div>
        </>
      )}
      {returns.length > 0 && (
        <Group title={t("returnsTitle")} count={count(returns)} hint={t("returnsHint")}>{returns.map(row)}</Group>
      )}
      {unload.length > 0 && (
        <>
          <Group title={t("unloadTitle")} count={count(unload)}>{unload.map(row)}</Group>
          <div className="cr-pad">
            <BatchButton batch="unload" ids={unload.map((s) => s.id)} done={t("unloaded")}>{t("unloadAll", { count: unload.length }) + pieces(unload)}</BatchButton>
          </div>
        </>
      )}
      {left.length > 0 && (
        <>
          <Group title={t("leftTitle")} count={count(left)}>{left.map(row)}</Group>
          {leftToLoad.length > 0 && (
            <div className="cr-pad">
              <BatchButton batch="load" ids={leftToLoad.map((s) => s.id)} done={t("loaded")} quiet>{t("takeNow", { count: leftToLoad.length })}</BatchButton>
            </div>
          )}
        </>
      )}
      {held.length > 0 && <Group title={t("heldTitle")} count={count(held)}>{held.map(row)}</Group>}
      {load.length + returns.length + unload.length + left.length + held.length === 0 && <None title={t("nothingAtDepot")} hint={t("depotHint")} />}
    </>
  );
}
