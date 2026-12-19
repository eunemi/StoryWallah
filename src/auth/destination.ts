import "server-only";
import { getStory } from "@/data/catalog";
import { catalogUrl, storyPath } from "@/domain/catalog";
import { search } from "@/data/search";

const allowed = new Set([
  "/",
  "/account",
  "/account/library",
  "/account/orders",
  "/account/saved",
  "/account/settings",
  "/account/telegram",
  "/account/support",
]);
export function destination(value: unknown): string {
  const fallback = "/account";
  if (
    typeof value !== "string" ||
    value.length > 1000 ||
    !/^\/(?!\/)/.test(value) ||
    /[\\#\x00-\x1f]/.test(value)
  )
    return fallback;
  const [path, query] = value.split("?");
  if (allowed.has(path)) return path;
  const params = new URLSearchParams(query);
  if (path === "/stories")
    return catalogUrl(search(Object.fromEntries(params)).filters);
  if (!/^\/stories\/[a-z0-9-]+$/.test(path)) return fallback;
  const story = getStory(path.slice("/stories/".length));
  if (!story) return fallback;
  const selected = story.plans.find(
    (p) => p.available && p.id === params.get("plan"),
  );
  return (
    storyPath(story) +
    (selected ? "?plan=" + encodeURIComponent(selected.id) : "")
  );
}
