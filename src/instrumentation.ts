/** Runs once when the server starts: the live server stops at once when a required setting is missing (see `src/lib/config.ts`). */
export async function register() {
  // Not while building the image: the settings arrive only when the container runs.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { exitOnConfigProblems } = await import("./lib/config");
  exitOnConfigProblems("web");
}
