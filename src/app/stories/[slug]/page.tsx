import { site } from "@/backend/auth/config";
import { notFound } from "next/navigation";
import { StoryDetails } from "@/frontend/components/StoryDetails";
import { storyPath } from "@/shared/domain/catalog";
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
  const structured = {
    "@context": "https://schema.org",
    "@type": "CreativeWorkSeries",
    name: story.title,
    description: story.description,
    inLanguage: story.language,
    genre: story.genre,
    url: new URL(storyPath(story), site).href,
    image: new URL(story.media.cover, site).href,
    ...(story.author
      ? { author: { "@type": "Person", name: story.author } }
      : {}),
  };
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structured).replace(/</g, "\\u003c"),
        }}
      />
      <StoryDetails {...{ story, similar, selected }} />
    </>
  );
}
