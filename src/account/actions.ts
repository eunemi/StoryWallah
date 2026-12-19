"use server";
import { revalidatePath } from "next/cache";
import { requireAccount } from "@/auth/server";
import { storyMap } from "./data";
import { avatars } from "./model";
import { languages } from "@/domain/catalog";
import type { Feedback } from "@/auth/actions";
export async function setBookmark(storyId: string, save: boolean) {
  const { id, client } = await requireAccount();
  if (!storyMap.has(storyId) || typeof save !== "boolean") return false;
  const table = client.from("saved_stories");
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
  const { id, client } = await requireAccount("/account/settings");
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
  const { error } = await client.from("customer_profiles").upsert(
    {
      user_id: id,
      display_name,
      avatar,
      language,
      access_reminders: form.has("access_reminders"),
      story_updates: form.has("story_updates"),
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: "Changes couldn’t be saved. Please try again." };
  revalidatePath("/account", "layout");
  return { success: "Your preferences have been saved." };
}
