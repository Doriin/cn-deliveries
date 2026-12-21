import { COURIER_APP_ROLES, currentUser, securityDue } from "@/lib/auth";
import { takeStep } from "@/lib/courierStep";

/**
 * One step from the driver app. A route and not a server action: the app sends these in the background, with its own time
 * limit, without holding back what the driver does on the screen. A status other than 200 means "keep it": the phone sends it
 * again after sign-in (401, 403) or later.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user || securityDue(user) || !COURIER_APP_ROLES.includes(user.role)) return Response.json({ error: "signedOut" }, { status: 401 });
  const form = await req.formData();
  // Made by another driver who used this phone: it waits for them.
  if (form.get("user") !== user.id) return Response.json({ error: "signedOut" }, { status: 403 });
  return Response.json(await takeStep(user.id, form));
}
