/**
 * Settings the live server (`NODE_ENV=production`) refuses to start without: the web app (`src/instrumentation.ts`)
 * and the worker check them first. Empty list when all is well, or outside production.
 */
export function configProblems(env: Record<string, string | undefined> = process.env): string[] {
  if (env.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  // Links in label QR codes, shop plugins, Shopify and status updates are built from it, never from the request's Host.
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(env.PUBLIC_URL ?? "")) {
    problems.push("PUBLIC_URL must be this TMS's https address, e.g. https://tms.cn-deliveries.com");
  }
  const session = env.SESSION_SECRET ?? "";
  if (session.length < 32 || session.startsWith("change-me")) problems.push("SESSION_SECRET must be a random string of at least 32 characters (openssl rand -base64 32)");
  // The local database password from docker-compose.yml and .env.example is public.
  if ((env.DATABASE_URL ?? "").includes(":cn_local_pw@")) problems.push("DATABASE_URL uses the public local password: set POSTGRES_PASSWORD (letters and digits, e.g. openssl rand -hex 24)");
  const key = env.ENCRYPTION_KEY ?? "";
  if (key.length < 32 || key.startsWith("change-me")) problems.push("ENCRYPTION_KEY must be a random string of at least 32 characters (openssl rand -base64 32)");
  else if (key === session) problems.push("ENCRYPTION_KEY must not be the same as SESSION_SECRET");
  return problems;
}

/** Stops the process with the list of what to set. */
export function exitOnConfigProblems(who: string): void {
  const problems = configProblems();
  if (problems.length === 0) return;
  console.error(`[${who}] cannot start on the live server:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
