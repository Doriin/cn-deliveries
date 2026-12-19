"use client";

import { ErrorView } from "@/components/ErrorView";

export default function OfficeError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView reset={reset} />;
}
