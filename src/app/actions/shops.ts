"use server";

import { revalidatePath } from "next/cache";
import { requireClient, requireUser } from "@/lib/auth";
import { str } from "@/lib/form";
import { db } from "@/lib/db";
import { newWebhookSecret, PLATFORMS } from "@/lib/shopApi";
import { seal, shopDomain } from "@/lib/shopify";
import { createConnection, revokeConnection } from "@/lib/shopConnections";
import type { FormState } from "@/components/ActionForm";

export type NewKeyState = { error?: string; key?: string; platform?: string };

/** A client makes a key for their shop. It is shown once. */
export async function createShopKey(_: NewKeyState, form: FormData): Promise<NewKeyState> {
  const { user, client } = await requireClient();
  const slug = str(form, "platform") ?? "";
  const platform = PLATFORMS[slug];
  if (!platform || platform === "SHOPIFY") return { error: "requiredFields" };
  const { key } = await createConnection(client.id, platform, user.id);
  revalidatePath("/portal/integrations");
  return { key, platform: slug };
}

/** A client disconnects one of their shops: its key stops working. */
export async function revokeShop(_: FormState, form: FormData): Promise<FormState> {
  const { client } = await requireClient();
  const ok = await revokeConnection(str(form, "id") ?? "", client.id);
  revalidatePath("/portal/integrations");
  return ok ? { ok: true } : { error: "notFound" };
}

/** The office disconnects a client's shop. */
export async function revokeShopByOffice(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN", "DISPATCHER"]);
  const ok = await revokeConnection(str(form, "id") ?? "", null);
  revalidatePath(`/clients/${str(form, "clientId") ?? ""}`);
  return ok ? { ok: true } : { error: "notFound" };
}

/** The office saves the Shopify app made for a client's store; the store then installs it from Shopify's link. */
export async function saveShopifyApp(_: FormState, form: FormData): Promise<FormState> {
  await requireUser(["ADMIN"]);
  const clientId = str(form, "clientId") ?? "";
  const domain = shopDomain(str(form, "shopifyDomain") ?? "");
  const clientIdApp = str(form, "shopifyClientId");
  const secret = str(form, "shopifyClientSecret");
  if (!domain) return { error: "invalidShopDomain" };
  if (!clientIdApp || !secret) return { error: "requiredFields" };
  const existing = await db.shopConnection.findUnique({ where: { shopifyDomain: domain } });
  if (existing && existing.clientId !== clientId) return { error: "shopTaken" };
  const app = { shopifyClientId: clientIdApp, shopifyClientSecret: seal(secret), shopUrl: `https://${domain}` };
  if (existing) await db.shopConnection.update({ where: { id: existing.id }, data: app });
  else await db.shopConnection.create({ data: { ...app, clientId, platform: "SHOPIFY", shopifyDomain: domain, webhookSecret: newWebhookSecret() } });
  revalidatePath(`/clients/${clientId}`);
  return { ok: true };
}
