import { Trailer } from "@/frontend/media/Trailer";
import type { Story } from "@/shared/domain/catalog";
import Image from "next/image";
import Link from "next/link";

import {
  ChevronRight,
  Headphones,
  Languages,
  Plus,
  BookOpen,
} from "lucide-react";

import { Bookmarks } from "@/frontend/account/Bookmarks";
import { catalogUrl, episodes } from "@/shared/domain/catalog";
import { Save, Collection } from "@/frontend/components/Stories";
import { Player } from "@/frontend/components/Player";
import { PlanSelector } from "@/frontend/components/Plans";

const faq = [
  [
    "Can I listen before buying?",
    "Use the free preview player above. The language is listed with each preview.",
  ],
  [
    "How will I receive my episodes?",
    "Private channels require verified ownership and payment or an authorized free order. Your personal invitations appear in Telegram settings.",
  ],
  [
    "How long will access last?",
    "Each plan lists its duration and included episodes. Lifetime plans have no scheduled expiration.",
  ],
  [
    "Can I purchase a plan now?",
    "You can review a cart and place an order. Payment options appear at checkout. Link Telegram in your account to join.",
  ],
];
export function StoryDetails({
  story,
  similar,
  selected,
  preview = false,
}: {
  story: Story;
  similar: Story[];
  selected?: string;
  preview?: boolean;
}) {
  const { media } = story;
  const initialPlan = story.plans.find(
    (p) => p.available && p.id === selected,
  )?.id;
  return (
    <Bookmarks items={[story, ...similar]}>
      <main id="main" className="details-page">
        <div className={"backdrop-art" + (media.banner ? "" : " soft")}>
          <Image
            unoptimized={preview}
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
                unoptimized={preview}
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
            {story.trailer && story.placement !== "home" && (
              <Trailer
                src={story.trailer}
                title={story.trailerTitle}
                description={story.trailerDescription}
                poster={story.thumbnail}
              />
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
