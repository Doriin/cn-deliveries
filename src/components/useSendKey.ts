"use client";

import { useRef } from "react";
import { newSendKey } from "@/lib/sendKey";

/**
 * The one-time key of a form: the same for every try, until `renew()` once the send was saved, or until the form is about
 * something else (`about`).
 */
export function useSendKey(about = "") {
  const held = useRef<{ about: string; key: string } | null>(null);
  return {
    get: () => {
      if (held.current?.about !== about) held.current = { about, key: newSendKey() };
      return held.current.key;
    },
    renew: () => {
      held.current = null;
    },
  };
}
