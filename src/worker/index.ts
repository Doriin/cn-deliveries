import cron from "node-cron";

try {
  process.loadEnvFile(".env");
} catch {
  // env comes from the environment (Docker)
}

async function main() {
  const { exitOnConfigProblems } = await import("../lib/config");
  exitOnConfigProblems("worker");
  // Imported after the env is loaded so Prisma picks up DATABASE_URL.
  const { syncAll, sheetsConfigured } = await import("./sheets/sync");
  const minutes = Math.max(1, Number(process.env.SHEETS_SYNC_MINUTES ?? 2));
  let running = false;

  async function tick() {
    if (running) return;
    if (!sheetsConfigured()) {
      console.warn("[sheets] GOOGLE_SERVICE_ACCOUNT_JSON missing, skipping sync");
      return;
    }
    running = true;
    try {
      await syncAll();
    } catch (e) {
      console.error("[sheets] sync failed", e);
    } finally {
      running = false;
    }
  }

  console.log(`[worker] Google Sheets sync every ${minutes} min`);
  cron.schedule(`*/${minutes} * * * *`, tick);
  void tick();

  const { pushShopUpdates } = await import("./shops/push");
  let pushing = false;
  async function push() {
    if (pushing) return;
    pushing = true;
    try {
      await pushShopUpdates();
    } catch (e) {
      console.error("[shops] status push failed", e);
    } finally {
      pushing = false;
    }
  }
  console.log("[worker] shop status updates every 1 min");
  cron.schedule("* * * * *", push);
  void push();

  // Personal data of parcels closed 12 months ago, and short-lived records: every night, and once at start.
  const { removeOldPersonalData, removeOldRecords } = await import("../lib/retention");
  async function clean() {
    try {
      const { parcels, files } = await removeOldPersonalData();
      await removeOldRecords();
      if (parcels) console.log(`[retention] personal data removed from ${parcels} parcels (${files} photos and signatures)`);
    } catch (e) {
      console.error("[retention] failed", e);
    }
  }
  console.log("[worker] personal data older than 12 months removed daily at 03:30 (Chisinau time)");
  cron.schedule("30 3 * * *", clean, { timezone: "Europe/Chisinau" });
  void clean();
}

void main();
