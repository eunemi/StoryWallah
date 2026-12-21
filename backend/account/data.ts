import "server-only";
import { cache } from "react";
import { session, requireAccount } from "@/backend/auth/server";
import { dbCheck } from "@/backend/database";
import type {
  Profile,
  Order,
  Access,
  Connection,
} from "@/shared/account/model";

export const requestTime = cache(() => Date.now());
export function pageNumber(raw: unknown) {
  return typeof raw === "string" && /^[1-9]\d{0,5}$/.test(raw)
    ? Number(raw)
    : 1;
}
const pageSize = 12;
function range(page: number, size = pageSize): [number, number] {
  const first = (page - 1) * size;
  return [first, first + size - 1];
}
export async function bookmarkState(ids: string[]) {
  const account = await session();
  if (!account) return null;
  if (!ids.length) return { ids: [] };
  const { data, error } = await account.client
    .from("wishlists")
    .select("story_id")
    .eq("user_id", account.id)
    .in("story_id", [...new Set(ids)]);
  dbCheck(error, "bookmarks");
  return { ids: (data ?? []).map((r: { story_id: string }) => r.story_id) };
}
export async function wishlist(page = 1, size = pageSize) {
  const { client, id } = await requireAccount();
  const { data, error, count } = await client
    .from("saved_catalog")
    .select("story_id", { count: "exact" })
    .eq("user_id", id)
    .order("saved_at", { ascending: false })
    .order("story_id")
    .range(...range(page, size));
  dbCheck(error, "wishlist");
  return {
    ids: (data ?? []).map((r: { story_id: string }) => r.story_id),
    pages: Math.ceil((count ?? 0) / size),
  };
}
export const profile = cache(async () => {
  const { client, id, email } = await requireAccount();
  const { data, error } = await client
    .from("profiles")
    .select(
      "display_name,avatar,language,notification_preferences(story_updates,access_reminders)",
    )
    .eq("user_id", id)
    .maybeSingle<
      Pick<Profile, "display_name" | "avatar" | "language"> & {
        notification_preferences: Pick<
          Profile,
          "story_updates" | "access_reminders"
        > | null;
      }
    >();
  dbCheck(error, "profile");
  const avatar = await client.rpc("my_avatar");
  const defaults: Profile = {
    photo: avatar.data || undefined,
    display_name: email.split("@")[0].slice(0, 60),
    avatar: "initials",
    language: "English",
    access_reminders: false,
    story_updates: false,
  };
  if (!data) return defaults;
  const { notification_preferences, ...identity } = data;
  return { ...defaults, ...identity, ...notification_preferences };
});
export async function subscriptions(
  page: number,
  view: "active" | "expired" | "all",
) {
  const { client, id } = await requireAccount();
  let query = client
    .from("library_access")
    .select(
      "id,story_title,story_id,plan_name,first_episode,last_episode,purchased_at,starts_at,expires_at,lifetime,status",
      { count: "exact" },
    )
    .eq("user_id", id);
  if (view !== "all") query = query.eq("status", view);
  const { data, error, count } = await query
    .order("purchased_at", { ascending: false })
    .order("id")
    .range(...range(page))
    .returns<Access[]>();
  dbCheck(error, "subscriptions");
  const rows = data ?? [];
  if (!rows.length) return { rows, pages: 0 };
  const info = await client.rpc("lifecycle_account", {
    op: "access",
    d: { ids: rows.map((row) => row.id) },
  });
  dbCheck(info.error, "access delivery");
  const current = info.data as Record<
    string,
    Pick<Access, "membership" | "renewed" | "revoke">
  >;
  return {
    rows: rows.map((row) => ({
      ...row,
      ...current[row.id],
      modern: Object.hasOwn(current, row.id),
    })),
    pages: Math.ceil((count ?? 0) / pageSize),
  };
}
export async function orders(page: number) {
  const { client, id } = await requireAccount();
  const { data, error, count } = await client
    .from("order_history")
    .select(
      "id,story_title,plan_name,paid_minor,currency,created_at,payment_status,fulfillment_status",
      { count: "exact" },
    )
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .order("id")
    .range(...range(page))
    .returns<Order[]>();
  dbCheck(error, "orders");
  const rows = data ?? [];
  if (!rows.length) return { rows, pages: 0 };
  const ids = await client
    .from("orders")
    .select("id")
    .eq("user_id", id)
    .in(
      "id",
      rows.map((row) => row.id),
    );
  dbCheck(ids.error, "purchase references");
  const current = new Set(ids.data?.map((x) => x.id));
  return {
    rows: rows.map((row) => ({ ...row, modern: current.has(row.id) })),
    pages: Math.ceil((count ?? 0) / pageSize),
  };
}
export async function accountTotals() {
  const { client, id } = await requireAccount();
  async function count(status?: "active" | "expired") {
    const query = client
      .from(status ? "library_access" : "order_history")
      .select("id", { count: "exact", head: true })
      .eq("user_id", id);
    const result = await (status ? query.eq("status", status) : query);
    dbCheck(result.error, "account totals");
    return result.count ?? 0;
  }
  const [active, expired, purchases] = await Promise.all([
    count("active"),
    count("expired"),
    count(),
  ]);
  return { active, expired, purchases };
}
export async function telegram() {
  const { client, id } = await requireAccount();
  const { data, error } = await client
    .from("telegram_accounts")
    .select("display_name,verified_at")
    .eq("user_id", id)
    .maybeSingle<Connection>();
  dbCheck(error, "Telegram connection");
  return data;
}

export async function supportTickets() {
  const { client, id } = await requireAccount("/account/support");
  const { data, error } = await client
    .from("support_tickets")
    .select("id,subject,body,status,response,created_at")
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(20);
  dbCheck(error, "support requests");
  return data;
}

export async function inbox(page: number) {
  const { client } = await requireAccount("/account/notifications");
  const { data, error } = await client.rpc("lifecycle_account", {
    op: "inbox",
    d: { offset: (page - 1) * 20 },
  });
  dbCheck(error, "notifications");
  return data as Array<{
    id: string;
    sent_at: string;
    read_at: string | null;
    body: string;
  }>;
}
