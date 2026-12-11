import fs from "node:fs/promises";
import { currentUser } from "@/lib/auth";
import { canOpenFile, fileOwner } from "@/lib/fileAccess";
import { contentType, resolveUpload } from "@/lib/uploads";

/** Every file is checked against what it belongs to (a delivery, a fuel receipt, a personnel or vehicle document). */
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const user = await currentUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  const rel = (await params).path.join("/");
  const owner = await fileOwner(rel, user);
  if (!canOpenFile(user, owner)) return new Response("Forbidden", { status: 403 });
  const full = resolveUpload(rel);
  if (!full) return new Response("Not found", { status: 404 });
  try {
    const buf = await fs.readFile(full);
    return new Response(buf, {
      headers: {
        "Content-Type": contentType(rel),
        "X-Content-Type-Options": "nosniff",
        // Personal documents leave no copy behind on a shared office computer.
        "Cache-Control": owner?.kind === "document" ? "private, no-store" : "private, max-age=86400",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
