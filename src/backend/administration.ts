import "server-only";
import { z } from "zod";
import { requireRole } from "@/auth/server";
import {
  catalogId,
  checked,
  dbCheck,
  publicSetting,
  trustedRpc,
  minor,
} from "./database";

export async function siteSetting(key: string) {
  return (await publicSetting(key))[0]?.value ?? null;
}
// Only server-held integration code can log worker events. No arbitrary payloads or secrets.
export function auditOperation(action: string, resource: string, id: string) {
  const label = z.string().regex(/^[a-z][a-z0-9_.-]{0,63}$/);
  return trustedRpc(
    "log_operation",
    {
      p_action: checked(label, action, "audit action"),
      p_resource: checked(label, resource, "audit resource"),
      p_id: checked(catalogId, id, "audit id"),
    },
    z.null(),
  );
}
export async function setChannelMapping(
  plan: string,
  channel: string,
  attach: boolean,
) {
  const { client } = await requireRole(["administrator"]);
  const { error } = await client.rpc("manage_mapping", {
    p_plan: checked(catalogId, plan, "access plan"),
    p_channel: checked(z.uuid(), channel, "channel"),
    p_attach: checked(z.boolean(), attach, "mapping"),
  });
  dbCheck(error, "channel mapping");
}
const editorial = z.strictObject({
  visibility: z.enum(["draft", "published", "archived"]),
  featured_rank: z.int().nonnegative().nullable(),
  trending_rank: z.int().nonnegative().nullable(),
});
export async function publishStory(
  id: string,
  values: z.input<typeof editorial>,
) {
  const { client } = await requireRole(["administrator"]);
  const { data, error } = await client
    .from("stories")
    .update(checked(editorial, values, "story"))
    .eq("id", checked(catalogId, id, "story ID"))
    .select("id")
    .single();
  dbCheck(error, "publication");
  return checked(catalogId, data?.id, "published story", true);
}
const pricing = z.strictObject({
  selling_minor: minor.positive(),
  original_minor: minor.nullable(),
  renewal_minor: minor.positive().nullable(),
  active: z.boolean(),
});
export async function pricePlan(id: string, values: z.input<typeof pricing>) {
  const { client } = await requireRole(["administrator"]);
  const { data, error } = await client
    .from("access_plans")
    .update(checked(pricing, values, "pricing"))
    .eq("id", checked(catalogId, id, "plan ID"))
    .select("id")
    .single();
  dbCheck(error, "price update");
  return checked(catalogId, data?.id, "priced plan", true);
}
export async function respondToTicket(id: string, response: string) {
  const { client } = await requireRole(["support", "administrator"]);
  const { error } = await client
    .from("support_tickets")
    .update({
      response: checked(
        z.string().trim().min(1).max(5000),
        response,
        "ticket response",
      ),
      status: "in_progress",
    })
    .eq("id", checked(z.uuid(), id, "ticket"))
    .select("id")
    .single();
  dbCheck(error, "ticket update");
}
