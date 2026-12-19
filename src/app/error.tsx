"use client";

import { ErrorView } from "@/components/ErrorView";

export default function RootError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView alone reset={reset} />;
}
