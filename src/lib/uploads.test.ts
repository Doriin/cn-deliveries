import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cleanImage } from "./uploads";

const photo = (orientation = 1) =>
  sharp({ create: { width: 40, height: 20, channels: 3, background: "#c33" } })
    .withMetadata({ orientation })
    .withExifMerge({ IFD0: { Make: "Phone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "47/1 1/1 30/1" } })
    .jpeg()
    .toBuffer();

describe("cleanImage", () => {
  it("drops EXIF and GPS, and turns the picture upright", async () => {
    const before = await photo(6);
    expect((await sharp(before).metadata()).exif).toBeDefined();
    const { buf, ext } = await cleanImage(before);
    const meta = await sharp(buf).metadata();
    expect(ext).toBe("jpg");
    expect(meta.exif).toBeUndefined();
    expect([meta.width, meta.height]).toEqual([20, 40]);
  });

  it("judges by the bytes, not the declared type", async () => {
    await expect(cleanImage(Buffer.from("<script>alert(1)</script>"))).rejects.toThrow("invalidFile");
    await expect(cleanImage(Buffer.from("%PDF-1.7\n"))).rejects.toThrow("invalidFile");
    // JPEG start, then nothing a decoder can read.
    await expect(cleanImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))).rejects.toThrow("invalidFile");
    const png = await sharp({ create: { width: 4, height: 4, channels: 4, background: "#0000" } }).png().toBuffer();
    expect((await cleanImage(png)).ext).toBe("png");
  });
});
