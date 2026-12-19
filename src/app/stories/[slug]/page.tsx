import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ChevronRight,
  Headphones,
  Languages,
  Plus,
  BookOpen,
} from "lucide-react";
import { getStory, related } from "@/backend/catalog";
import { Bookmarks } from "@/account/Bookmarks";
import { catalogUrl, episodes, storyPath } from "@/domain/catalog";
import { Save, Collection } from "@/components/Stories";
import { Player } from "@/components/Player";
import { PlanSelector } from "@/components/Plans";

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
const faq = [
  [
    "Can I listen before buying?",
    "Use the free preview player above. The language is listed with each preview.",
  ],
  [
    "How will I receive my episodes?",
    "When checkout launches, a verified payment will unlock an invitation to a private Telegram channel. Premium episodes will stay on Telegram.",
  ],
  [
    "How long will access last?",
    "Each plan lists its duration and included episodes. Lifetime plans have no scheduled expiration.",
  ],
  [
    "Can I purchase a plan now?",
    "Checkout, payments and private channel invitations are unavailable in this development preview.",
  ],
];
export default async function Details({ params, searchParams }: Props) {
  const story = await getStory((await params).slug);
  if (!story) notFound();
  const { media } = story;
  const similar = await related(story);
  const selected = (await searchParams).plan;
  const initialPlan = story.plans.find(
    (p) => p.available && p.id === selected,
  )?.id;
  return (
    <Bookmarks items={[story, ...similar]}>
      <main id="main" className="details-page">
        <div className={"backdrop-art" + (media.banner ? "" : " soft")}>
          <Image
            src={media.banner ?? media.cover}
            alt=""
            fill
            sizes="100vw"
            quality={90}
            preload
          />
        </div>
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link>
            <ChevronRight />
            <Link href="/stories">Stories</Link>
            <ChevronRight />
            <Link href={catalogUrl({ genre: story.genre })}>{story.genre}</Link>
          </nav>
          <section className="story-head" aria-label="Story details">
            <div className="poster">
              <Image
                src={media.cover}
                alt={media.alt}
                fill
                sizes="(max-width: 700px) 28vw, 290px"
                preload
              />
            </div>
            <div className="story-heading">
              <div className="story-kicker">
                {story.genres?.join(" · ") || story.genre}
                <span /> {story.status}
              </div>
              <h1>{story.title}</h1>
              <div className="story-meta">
                <span>
                  <Languages />
                  {story.language}
                </span>
                <span>
                  <Headphones />
                  {episodes(story)}
                </span>
              </div>
              {story.author && <p>By {story.author}</p>}
              {story.narrator && <p>Narrated by {story.narrator}</p>}
            </div>
            <p className="story-description">{story.description}</p>
            {story.rating && <p>Rating · {story.rating}</p>}
            {story.trailer && (
              <a className="text-gold" href={story.trailer}>
                Watch trailer
              </a>
            )}
            <div className="listen-row">
              <Player tracks={media.previews} />
              <Save story={story} />
            </div>
          </section>
          <PlanSelector
            story={story}
            initialPlan={initialPlan}
            key={story.slug + initialPlan}
          >
            <section className="questions">
              <h2>Frequently asked questions</h2>
              {faq.map(([q, a]) => (
                <details key={q}>
                  <summary>
                    {q}
                    <Plus size={19} />
                  </summary>
                  <p>{a}</p>
                </details>
              ))}
            </section>
          </PlanSelector>
          <Collection
            items={similar}
            title="Related Stories"
            icon={<BookOpen />}
            viewAll="/stories"
          />
        </div>
      </main>
    </Bookmarks>
  );
}
