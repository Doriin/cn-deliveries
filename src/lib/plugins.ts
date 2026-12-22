import fs from "node:fs/promises";
import path from "node:path";
import { zip } from "./zip";

/** The shop plugins in `integrations/`, downloaded as zips with this TMS's address already filled in. */

export const PLUGINS = {
  woocommerce: { dir: "integrations/woocommerce", file: "cn-deliveries-woocommerce.zip" },
  prestashop: { dir: "integrations/prestashop", file: "cndeliveries.zip" },
  opencart: { dir: "integrations/opencart", file: "cn-deliveries.ocmod.zip" },
} as const;

export type PluginSlug = keyof typeof PLUGINS;
export const isPlugin = (v: string): v is PluginSlug => Object.hasOwn(PLUGINS, v);

const TOKEN = "__CN_API_URL__";
const TEXT = /\.(php|twig|tpl|xml|js|css|json|txt|html|ini)$/i;

async function walk(root: string, rel = ""): Promise<{ name: string; full: string | null }[]> {
  const out: { name: string; full: string | null }[] = [];
  const entries = (await fs.readdir(path.join(root, rel), { withFileTypes: true })).filter((e) => !e.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const name = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push({ name: `${name}/`, full: null }, ...(await walk(root, name)));
    else if (e.isFile()) out.push({ name, full: path.join(root, name) });
  }
  return out;
}

export async function pluginZip(slug: PluginSlug, baseUrl: string): Promise<Buffer> {
  const root = path.join(/* turbopackIgnore: true */ process.cwd(), PLUGINS[slug].dir);
  const files = await walk(root);
  return zip(
    await Promise.all(
      files.map(async (f) => {
        if (!f.full) return { name: f.name };
        const data = await fs.readFile(f.full);
        return { name: f.name, data: TEXT.test(f.name) ? Buffer.from(data.toString("utf8").replaceAll(TOKEN, baseUrl)) : data };
      }),
    ),
  );
}
