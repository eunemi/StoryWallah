import { pages, route } from "@/admin/schema";
import "server-only";
import { getStory } from "@/backend/catalog";
import { catalogUrl, storyPath } from "@/domain/catalog";
import { parseFilters } from "@/backend/catalog";

const allowed = new Set([
  ...pages.map(route),
  "/",
  "/cart",
  "/checkout",
  "/account",
  "/account/library",
  "/account/orders",
  "/account/saved",
  "/account/notifications",
  "/account/settings",
  "/account/telegram",
  "/account/support",
]);
export async function destination(value: unknown): Promise<string> {
  const fallback = "/account";
  if (
    typeof value !== "string" ||
    value.length > 1000 ||
    !/^\/(?!\/)/.test(value) ||
    /[\\#\x00-\x1f]/.test(value)
  )
    return fallback;
  const [path, query] = value.split("?");
  if (/^\/orders\/[0-9a-f-]{36}$/.test(path)) return path;
  if (allowed.has(path)) return path;
  const params = new URLSearchParams(query);
  if (path === "/stories")
    return catalogUrl(await parseFilters(Object.fromEntries(params)));
  if (!/^\/stories\/[a-z0-9-]+$/.test(path)) return fallback;
  const story = await getStory(path.slice("/stories/".length));
  if (!story) return fallback;
  const selected = story.plans.find(
    (p) => p.available && p.id === params.get("plan"),
  );
  return (
    storyPath(story) +
    (selected ? "?plan=" + encodeURIComponent(selected.id) : "")
  );
}
