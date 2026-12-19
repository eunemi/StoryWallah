import { notFound } from "next/navigation";
import { StoryDetails } from "@/components/StoryDetails";
import { storyPath } from "@/domain/catalog";
import type { Metadata } from "next";
import { getStory, related } from "@/backend/catalog";
type Props = {
  searchParams: Promise<{ plan?: string }>;
  params: Promise<{ slug: string }>;
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const story = await getStory((await params).slug);
  if (!story) notFound();
  const title =
    story.seoTitle ||
    story.title +
      " – " +
      story.language +
      " " +
      story.genre +
      " Audio Story | StoryWallah";
  return {
    title,
    description: story.seoDescription || story.description,
    alternates: { canonical: storyPath(story) },
    openGraph: {
      type: "website",
      siteName: "StoryWallah",
      title,
      description: story.seoDescription || story.description,
      url: storyPath(story),
      images: [
        { url: story.media.banner ?? story.media.cover, alt: story.media.alt },
      ],
    },
  };
}
export default async function Details({ params, searchParams }: Props) {
  const story = await getStory((await params).slug);
  if (!story) notFound();

  const similar = await related(story);
  const selected = (await searchParams).plan;
  return <StoryDetails {...{ story, similar, selected }} />;
}
