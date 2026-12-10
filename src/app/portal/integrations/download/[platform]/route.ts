import { headers } from "next/headers";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isPlugin, PLUGINS, pluginZip } from "@/lib/plugins";
import { baseUrl } from "@/lib/shopApi";

export async function GET(_: Request, { params }: { params: Promise<{ platform: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  if (user.role === "CLIENT") {
    const client = user.clientId ? await db.client.findUnique({ where: { id: user.clientId }, select: { active: true } }) : null;
    if (!client?.active) return new Response("Forbidden", { status: 403 });
  }
  const { platform } = await params;
  if (!isPlugin(platform)) return new Response("Not found", { status: 404 });
  const body = await pluginZip(platform, baseUrl(await headers()));
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${PLUGINS[platform].file}"`, "Cache-Control": "private, no-store" },
  });
}
