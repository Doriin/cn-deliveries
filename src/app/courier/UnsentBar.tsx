"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CloudUpload, WifiOff } from "lucide-react";
import { useErrorText } from "@/components/courier/guard";
import { outbox, useOutbox } from "@/components/courier/outbox";
import { dropDraft } from "@/components/courier/useParcelDraft";
import { Spinner } from "@/components/ui";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** How often what waits on the phone is tried again while the app is on screen. */
const RETRY_MS = 30_000;

/**
 * Over every screen of the app: that there is no signal, and how many steps the office does not have yet. It also sends them:
 * when the app opens or comes back on screen, when the signal is back, every half a minute, and when the driver asks.
 */
export function UnsentBar({ user }: { user: string }) {
  const t = useTranslations("courier");
  const errorText = useErrorText();
  const router = useRouter();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const { steps, sending, signedOut } = useOutbox();
  const count = steps.filter((s) => s.state === "unsent").length;

  useEffect(() => {
    void outbox.open(user).then(() => outbox.flush());
    const again = () => {
      if (document.visibilityState === "visible") void outbox.reload().then(() => outbox.flush());
    };
    const id = window.setInterval(again, RETRY_MS);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [user]);

  useEffect(
    () =>
      outbox.onAnswered((step, error) => {
        void dropDraft(step.parcel, step.key);
        if (error) toast.error(`${step.label}: ${errorText(error)}`, { duration: 15_000 });
        else if (step.state === "held") toast.warning(t("checkingToast", { address: step.label }), { duration: 10_000 });
        // Not under a driver who is taking a signature: the list reloads by itself later.
        if (!document.querySelector("[data-vaul-drawer]")) router.refresh();
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [router],
  );

  const sendAll = async () => {
    if (!(await outbox.flush())) toast.error(t("notSentYet"), { id: "unsent" });
  };

  return (
    <div role="status">
      {count > 0 ? (
        <div className="cr-offline" data-unsent>
          <CloudUpload aria-hidden />
          <p>{t("unsent", { count })}{!online && <small>{t("noSignal")}</small>}</p>
          {signedOut ? <a href="/login">{t("signIn")}</a> : <button type="button" disabled={sending} aria-busy={sending} onClick={sendAll}>{sending && <Spinner className="h-4 w-4" />}{t("sendNow")}</button>}
        </div>
      ) : !online && <div className="cr-offline"><WifiOff aria-hidden /><p>{t("offline")}</p></div>}
    </div>
  );
}
