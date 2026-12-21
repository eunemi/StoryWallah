import { previewStory } from "@/backend/admin/preview";
import { related } from "@/backend/catalog";
import { StoryDetails } from "@/frontend/components/StoryDetails";
export const metadata = { robots: { index: false, follow: false } };
export default async function Preview({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const story = await previewStory((await params).id);
  return (
    <>
      <p className="wrap py-4">
        Staff preview · saved content and enabled plans
      </p>
      <StoryDetails preview story={story} similar={await related(story)} />
    </>
  );
}
