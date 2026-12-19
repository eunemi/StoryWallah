import { guard } from "@/admin/server";
import { record, related } from "@/backend/catalog";
import { privateSrc } from "@/media/types";
import { StoryDetails } from "@/components/StoryDetails";
import { notFound } from "next/navigation";
export const metadata = { robots: { index: false, follow: false } };
export default async function Preview({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { client } = await guard("stories");
  const result = await client.rpc("story_preview", {
    story: (await params).id,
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
  return (
    <>
      <p className="wrap py-4">
        Staff preview · saved content and enabled plans
      </p>
      <StoryDetails preview story={story} similar={await related(story)} />
    </>
  );
}
