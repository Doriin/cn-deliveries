"use client";

import { usePathname } from "next/navigation";
import { Toaster } from "sonner";

/** The app's toaster everywhere but the courier app, which has its own at the bottom. */
export function RootToaster() {
  if (usePathname().startsWith("/courier")) return null;
  return <Toaster position="top-center" duration={4000} offset={16} mobileOffset={{ top: "max(12px, env(safe-area-inset-top))" }} />;
}

/** In the courier app messages come up from the bottom, above the tab bar or the buttons (see courier.css, --toast). */
export function CourierToaster() {
  const offset = { bottom: "var(--toast)", left: "16px", right: "16px" };
  return <Toaster position="bottom-center" duration={3500} gap={8} offset={offset} mobileOffset={offset} toastOptions={{ classNames: { toast: "cr-toast" } }} />;
}
