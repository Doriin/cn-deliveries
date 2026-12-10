import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { zip } from "./zip";

describe("zip", () => {
  it("makes an archive that unzip reads back byte for byte", () => {
    const big = Buffer.from("<?php echo 'Livrare în Chișinău';\n".repeat(200));
    const tiny = Buffer.from("x");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zip-"));
    const file = path.join(dir, "t.zip");
    fs.writeFileSync(file, zip([{ name: "cn-deliveries/" }, { name: "cn-deliveries/a.php", data: big }, { name: "cn-deliveries/sub/ț.txt", data: tiny }]));
    const out = path.join(dir, "out");
    execFileSync("unzip", ["-q", file, "-d", out]);
    expect(fs.readFileSync(path.join(out, "cn-deliveries/a.php"))).toEqual(big);
    expect(fs.readFileSync(path.join(out, "cn-deliveries/sub/ț.txt"))).toEqual(tiny);
    expect(execFileSync("unzip", ["-t", file]).toString()).toContain("No errors detected");
  });
});
