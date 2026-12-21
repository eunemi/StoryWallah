"use server";
import { revalidatePath } from "next/cache";
import { requireAccount } from "@/backend/auth/server";
import { catalogId, dbCheck } from "@/backend/database";
import { avatars } from "@/shared/account/model";
import { languages } from "@/shared/domain/catalog";
import type { Feedback } from "@/backend/auth/actions";
export async function setBookmark(storyId: string, save: boolean) {
  const { id, client } = await requireAccount();
  if (!catalogId.safeParse(storyId).success || typeof save !== "boolean")
    return false;
  const table = client.from("wishlists");
  const { error } = save
    ? await table.insert({ story_id: storyId, user_id: id })
    : await table.delete().eq("story_id", storyId).eq("user_id", id);
  if (error && !(save && error.code === "23505")) return false;
  revalidatePath("/", "layout");
  return true;
}

export async function updateProfile(
  _previous: Feedback,
  form: FormData,
): Promise<Feedback> {
  const { client } = await requireAccount("/account/settings");
  const display_name = String(form.get("display_name") ?? "").trim();
  const avatar = avatars.find((a) => a === form.get("avatar"));
  const language = languages.find((l) => l === form.get("language"));
  if (
    !display_name ||
    display_name.length > 60 ||
    /[\x00-\x1f]/.test(display_name)
  )
    return { error: "Enter a display name of 1–60 characters." };
  if (!avatar || !language)
    return { error: "Select an available avatar and language." };
  const { error } = await client.rpc("save_profile", {
    p_name: display_name,
    p_avatar: avatar,
    p_language: language,
    p_updates: form.has("story_updates"),
    p_reminders: form.has("access_reminders"),
  });
  if (error) return { error: "Changes couldn’t be saved. Please try again." };
  revalidatePath("/account", "layout");
  return { success: "Your preferences have been saved." };
}

export async function markNotification(id: string) {
  const path = "/account/notifications";
  const { client } = await requireAccount(path);
  const { error } = await client.rpc("lifecycle_account", {
    op: "read",
    d: { id },
  });
  dbCheck(error, "mark read");
  revalidatePath(path);
}
