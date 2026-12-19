import "server-only";
import { cache } from "react";
import { session, requireAccount } from "@/auth/server";
import { published } from "@/data/catalog";
import type { Profile, Order, Access, Connection } from "./model";
export const storyMap = new Map(published.map((r) => [r.story.id, r.story]));

export const wishlist = cache(async () => {
  const account = await session();
  if (!account) return null;
  const { data, error } = await account.client
    .from("saved_stories")
    .select("story_id")
    .eq("user_id", account.id)
    .order("saved_at", { ascending: false });
  if (error) return { ids: [], failed: true };
  return {
    ids: data.map((row: { story_id: string }) => row.story_id),
    failed: false,
  };
});
export const profile = cache(async () => {
  const { client, id, email } = await requireAccount();
  const { data, error } = await client
    .from("customer_profiles")
    .select("display_name,avatar,language,story_updates,access_reminders")
    .eq("user_id", id)
    .maybeSingle<Profile>();
  if (error) throw Error("Cannot load profile");
  const defaults: Profile = {
    display_name: email.split("@")[0].slice(0, 60),
    avatar: "initials",
    language: "English",
    access_reminders: false,
    story_updates: false,
  };
  return data ?? defaults;
});
export async function subscriptions() {
  const { client, id } = await requireAccount();
  const { data, error } = await client
    .from("story_access")
    .select(
      "id,story_title,story_id,plan_name,first_episode,last_episode,purchased_at,expires_at,status",
    )
    .eq("user_id", id)
    .order("purchased_at", { ascending: false })
    .returns<Access[]>();
  if (error) throw Error("Cannot load library");
  return data;
}
export async function orders() {
  const { client, id } = await requireAccount();
  const { data, error } = await client
    .from("customer_orders")
    .select(
      "id,story_title,plan_name,paid_paise,created_at,payment_status,fulfillment_status",
    )
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .returns<Order[]>();
  if (error) throw Error("Cannot load orders");
  return data;
}
export async function telegram() {
  const { client, id } = await requireAccount();
  const { data, error } = await client
    .from("telegram_connections")
    .select("display_name,verified_at")
    .eq("user_id", id)
    .maybeSingle<Connection>();
  if (error) throw Error("Cannot load connection");
  return data;
}
export const requestTime = cache(() => Date.now());
