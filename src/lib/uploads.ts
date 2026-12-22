import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import { MAX_DOCUMENT_BYTES, MAX_DOCUMENT_FILES } from "./company";

const ROOT = path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR ?? "./uploads");
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function write(buf: Buffer, ext: string, prefix: string): Promise<string> {
  const month = new Date().toISOString().slice(0, 7);
  const rel = path.posix.join(month, `${prefix}-${crypto.randomUUID()}.${ext}`);
  await fs.mkdir(path.join(/* turbopackIgnore: true */ ROOT, month), { recursive: true });
  await fs.writeFile(path.join(/* turbopackIgnore: true */ ROOT, rel), buf);
  return rel;
}

/**
 * A photo as it is kept: judged by its bytes (not its name or declared type), turned upright, and written again without
 * EXIF, GPS or other metadata. The courier app already does this in the phone; this covers a phone where that failed,
 * and anything sent some other way. Throws "invalidFile" for anything that is not a JPEG, PNG or WebP picture.
 */
export async function cleanImage(buf: Buffer): Promise<{ buf: Buffer; ext: string }> {
  const ext = sniff(buf);
  if (ext !== "jpg" && ext !== "png" && ext !== "webp") throw new Error("invalidFile");
  try {
    // 100 megapixels: any phone photo, but not a small file that unpacks into gigabytes.
    const img = sharp(buf, { limitInputPixels: 100_000_000 }).rotate();
    const out = ext === "jpg" ? img.jpeg({ quality: 88 }) : ext === "png" ? img.png() : img.webp({ quality: 88 });
    return { buf: await out.toBuffer(), ext };
  } catch {
    throw new Error("invalidFile");
  }
}

/** Saves an uploaded image. Returns the relative path, null when empty, or throws "invalidFile". */
export async function saveImageFile(file: FormDataEntryValue | null, prefix: string): Promise<string | null> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  if (file.size > MAX_BYTES) throw new Error("invalidFile");
  const image = await cleanImage(Buffer.from(await file.arrayBuffer()));
  return write(image.buf, image.ext, prefix);
}

/** What the first bytes say the file is, whatever its name or declared type. */
function sniff(buf: Buffer): string | null {
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

/** Saves the pages of a document (PDF or images). All of them are checked before any is written. Throws "invalidDocument". */
export async function saveDocumentFiles(files: FormDataEntryValue[], prefix: string): Promise<string[]> {
  const real = files.filter((f): f is File => typeof f !== "string" && f.size > 0);
  if (real.length > MAX_DOCUMENT_FILES || real.reduce((a, f) => a + f.size, 0) > MAX_DOCUMENT_BYTES) throw new Error("invalidDocument");
  const pages = await Promise.all(real.map(async (f) => {
    const buf = Buffer.from(await f.arrayBuffer());
    const ext = sniff(buf);
    // Pictures of a document lose their metadata too (a phone photo carries where it was taken).
    if (ext === "jpg" || ext === "png" || ext === "webp") return cleanImage(buf).catch(() => ({ buf, ext: null }));
    return { buf, ext };
  }));
  if (pages.some((p) => !p.ext)) throw new Error("invalidDocument");
  return Promise.all(pages.map((p) => write(p.buf, p.ext!, prefix)));
}

/** Removes stored files. One that is already gone is fine. */
export async function deleteFiles(rels: string[]): Promise<void> {
  for (const rel of rels) {
    const full = resolveUpload(rel);
    if (full) await fs.rm(full, { force: true });
  }
}

/** Saves a `data:image/png;base64,...` string (signature pad). */
export async function saveDataUrl(dataUrl: FormDataEntryValue | null, prefix: string): Promise<string | null> {
  if (typeof dataUrl !== "string" || !dataUrl) return null;
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error("invalidFile");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > MAX_BYTES) throw new Error("invalidFile");
  const image = await cleanImage(buf);
  return write(image.buf, image.ext, prefix);
}

/** Resolves a stored relative path safely inside the upload root (null if it escapes). */
export function resolveUpload(rel: string): string | null {
  const full = path.resolve(/* turbopackIgnore: true */ ROOT, rel);
  return full.startsWith(ROOT + path.sep) ? full : null;
}

export function contentType(rel: string): string {
  const ext = path.extname(rel).slice(1);
  if (ext === "pdf") return "application/pdf";
  return Object.entries(TYPES).find(([, e]) => e === ext)?.[0] ?? "application/octet-stream";
}
