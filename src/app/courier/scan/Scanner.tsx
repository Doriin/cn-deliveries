"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { Camera, CameraOff } from "lucide-react";
import { findParcel, type FindState } from "@/app/actions/courier";
import { guard, useErrorText } from "@/components/courier/guard";
import { extractTracking } from "@/lib/courier";
import { Spinner } from "@/components/ui";
import { vibrate } from "@/lib/vibrate";

const findAction = guard(findParcel);

type CameraState = "starting" | "live" | "insecure" | "unavailable";

/**
 * Live camera scanning needs HTTPS (or localhost). Over plain http on a phone the browser blocks the camera,
 * so we fall back to taking a photo of the label and decoding it.
 */
export function Scanner() {
  const t = useTranslations("courier");
  const errorText = useErrorText();
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<CameraState>("starting");
  const [error, setError] = useState<string | null>(null);
  const [state, run, pending] = useActionState<FindState, FormData>(findAction, {});
  const [opening, setOpening] = useState(false);
  /** A problem with what was typed, shown under the field. */
  const [typedError, setTypedError] = useState<string | null>(null);
  const typed = useRef(false);
  const busy = pending || opening;

  // The parcel is looked up first, so a lost signal leaves the courier here with what they typed.
  useEffect(() => {
    if (state.go) {
      setOpening(true);
      router.push(state.go);
    } else if (state.error) (typed.current ? setTypedError : setError)(errorText(state.error));
    // A new state object arrives after every search, so this runs once per search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const open = (text: string, byHand = false) => {
    setError(null);
    setTypedError(null);
    typed.current = byHand;
    const fd = new FormData();
    fd.set("q", text);
    startTransition(() => run(fd));
  };
  const go = (text: string) => {
    const tracking = extractTracking(text);
    if (!tracking) {
      setError(t("scanNoCode"));
      return false;
    }
    vibrate();
    open(tracking);
    return true;
  };

  useEffect(() => {
    if (!window.isSecureContext) return setCamera("insecure");
    if (!navigator.mediaDevices?.getUserMedia) return setCamera("unavailable");
    let controls: IScannerControls | undefined;
    let stopped = false;
    const reader = new BrowserMultiFormatReader();
    reader
      .decodeFromConstraints({ video: { facingMode: "environment" } }, video.current!, (result, _err, c) => {
        if (result && !stopped && extractTracking(result.getText())) {
          stopped = true;
          c.stop();
          go(result.getText());
        }
      })
      .then((c) => {
        controls = c;
        if (stopped) c.stop();
        else setCamera("live");
      })
      .catch(() => setCamera("unavailable"));
    return () => {
      stopped = true;
      controls?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const live = camera === "live";
  return (
    <div className="cr-scan">
      <div className="cr-cam" data-live={live || undefined}>
        <video ref={video} className="cr-cam-video" muted playsInline />
        {live ? (
          <div className="cr-cam-frame" aria-hidden>
            <span /><span /><span /><span />
            <i className="animate-scanline" />
          </div>
        ) : (
          <div className="cr-cam-msg">
            {camera === "starting" ? (
              <>
                <Spinner className="h-7 w-7" />
                {t("scanStarting")}
              </>
            ) : (
              <>
                <CameraOff aria-hidden />
                {t(camera === "insecure" ? "scanNoHttps" : "scanNoCamera")}
              </>
            )}
          </div>
        )}
        {busy && (
          <div className="cr-cam-busy" role="status">
            <Spinner className="h-7 w-7" />
            {t("searching")}
          </div>
        )}
      </div>
      {live && <p className="cr-hint">{t("scanHint")}</p>}

      {error && <p className="cr-error" role="alert">{error}</p>}

      <label className="cr-btn" data-go aria-disabled={busy || undefined}>
        <Camera aria-hidden />{t("scanPhoto")}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          disabled={busy}
          onChange={async (e) => {
            const input = e.target;
            const f = input.files?.[0];
            if (!f) return;
            setError(null);
            setOpening(true);
            const url = URL.createObjectURL(f);
            try {
              const result = await new BrowserMultiFormatReader().decodeFromImageUrl(url);
              go(result.getText());
            } catch {
              setError(t("scanNoCode"));
            } finally {
              setOpening(false);
              URL.revokeObjectURL(url);
              input.value = ""; // lets the courier retake the same shot
            }
          }}
        />
      </label>

      <form
        className="cr-manual"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const v = String(new FormData(e.currentTarget).get("q") ?? "").trim();
          if (v) open(v, true);
          else setTypedError(t("err.typeSomething"));
        }}
      >
        <label>
          <span>{t("scanManual")}</span>
          <input name="q" placeholder={t("scanManualHint")} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="search" className="cr-input" aria-invalid={!!typedError} onChange={() => setTypedError(null)} />
        </label>
        {typedError && <p className="cr-error" role="alert">{typedError}</p>}
        <button className="cr-btn" disabled={busy} aria-busy={pending}>
          {pending && <Spinner className="h-5 w-5" />}
          {t("find")}
        </button>
      </form>
    </div>
  );
}
