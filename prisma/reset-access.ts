import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

/**
 * For whoever runs the server, when an account cannot get in any more (the only admin lost the phone with the
 * authenticator app, or forgot the password): `npm run reset-access -- someone@example.com`.
 * Signs the account out everywhere, turns off two-step verification and prints a one-time password, which the person
 * replaces at their next sign-in.
 */

try {
  process.loadEnvFile(".env");
} catch {}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run reset-access -- <email>");
  const db = new PrismaClient();
  try {
    const user = await db.user.findUnique({ where: { email } });
    if (!user) throw new Error(`No account with the email ${email}.`);
    const password = randomBytes(12).toString("base64url");
    await db.$transaction([
      db.user.update({
        where: { id: user.id },
        data: { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true, totpSecret: null, totpEnabledAt: null, totpLastStep: null },
      }),
      db.session.deleteMany({ where: { userId: user.id } }),
      db.loginFailure.deleteMany({ where: { email } }),
    ]);
    console.log(`${user.name} (${email}) was signed out everywhere and two-step verification is off.`);
    console.log(`One-time password: ${password}`);
    console.log("At the next sign-in they choose a new password (and an admin sets up two-step verification again).");
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
