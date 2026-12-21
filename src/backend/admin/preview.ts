import "server-only";
import { guard } from "./server";
import { record } from "@/backend/catalog";
import { privateSrc } from "@/shared/media/types";
import { notFound } from "next/navigation";

export async function previewStory(id: string) {
  const { client } = await guard("stories");
  const result = await client.rpc("story_preview", {
    story: id,
  });
  if (!result.data) notFound();
  const story = record.parse(result.data);
  const m = story.media;
  m.cover = privateSrc(m.cover);
  if (m.banner) m.banner = privateSrc(m.banner);
  for (const track of m.previews)
    if (track.url) track.url = privateSrc(track.url);
  if (story.trailer) story.trailer = privateSrc(story.trailer);
  if (story.thumbnail) story.thumbnail = privateSrc(story.thumbnail);
  return story;
}
