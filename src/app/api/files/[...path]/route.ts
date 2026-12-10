import fs from "node:fs/promises";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { contentType, resolveUpload } from "@/lib/uploads";

/** A client sees only the proof of delivery of their own orders. */
async function isOwnProof(clientId: string | null, rel: string): Promise<boolean> {
  if (!clientId) return false;
  const found = await db.statusEvent.findFirst({
    where: { toStatus: "DELIVERED", undoneAt: null, shipment: { clientId, client: { active: true } }, OR: [{ photoPath: rel }, { signaturePath: rel }] },
    select: { id: true },
  });
  return !!found;
}

export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const user = await currentUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  const rel = (await params).path.join("/");
  if (user.role === "CLIENT" && !(await isOwnProof(user.clientId, rel))) return new Response("Forbidden", { status: 403 });
  const full = resolveUpload(rel);
  if (!full) return new Response("Not found", { status: 404 });
  try {
    const buf = await fs.readFile(full);
    return new Response(buf, { headers: { "Content-Type": contentType(rel), "Cache-Control": "private, max-age=86400" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
