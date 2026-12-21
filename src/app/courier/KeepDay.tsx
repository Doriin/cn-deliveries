"use client";

import { useEffect } from "react";
import { keepPages, type KeptPage } from "@/components/courier/keptPages";

/** Keeps the day's screens on the phone, so the app opens without signal. The list follows the day: only what changed is loaded again. */
export function KeepDay({ user, day, pages }: { user: string; day: string; pages: KeptPage[] }) {
  const list = JSON.stringify(pages);
  useEffect(() => keepPages({ user, day, pages: JSON.parse(list) }), [user, day, list]);
  return null;
}
