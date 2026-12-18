"use client";
import Image from "next/image";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  CirclePlay,
  Clock3,
  Compass,
  CreditCard,
  Flame,
  Ghost,
  Heart,
  Orbit,
  Search,
  Send,
  Swords,
  Tickets,
  VenetianMask,
  WandSparkles,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  genres,
  rupees,
  type Catalog,
  type Genre,
  storyPath,
  catalogUrl,
  type Offer,
  type Story,
} from "@/domain/catalog";
import { Dialog } from "./Dialogs";
import { PreviewDialog } from "./Player";
import { useRouter } from "next/navigation";
import { Collection } from "./Stories";
import { Hero } from "./Hero";

const genreIcons: Record<Genre, LucideIcon> = {
  Fantasy: WandSparkles,
  Romance: Heart,
  Thriller: VenetianMask,
  Horror: Ghost,
  Adventure: Compass,
  Mystery: Search,
  Action: Swords,
  "Science Fiction": Orbit,
};
const steps = [
  {
    icon: CirclePlay,
    title: "Find your story",
    text: "Browse the collection and listen to free previews.",
  },
  {
    icon: CreditCard,
    title: "Choose a plan",
    text: "Select how long you want to listen and complete payment.",
  },
  {
    icon: Send,
    title: "Listen on Telegram",
    text: "Receive a private channel invite for the duration of your plan.",
  },
];
function HowItWorks() {
  return (
    <section id="how">
      <h2>How StoryWallah Works</h2>
      <p className="note mt-2">
        A look at the planned experience. Purchases and channel access are
        coming later.
      </p>
      <ol className="steps">
        {steps.map(({ title, icon: Icon, text }, i) => (
          <li key={title}>
            <div className="flex justify-between items-center">
              <Icon size={30} />
              <span>0{i + 1}</span>
            </div>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
export function Storefront({ catalog }: { catalog: Catalog }) {
  const { featured, collections, offers } = catalog;
  const [panel, setPanel] = useState<Offer | null>(null);
  const [preview, setPreview] = useState<Story | null>(null);
  const router = useRouter();
  const explore = (story: Story) => {
    setPanel(null);
    router.push(storyPath(story));
  };
  const collection = (list: Catalog["collections"][number], i: number) => {
    const Icon = [Flame, Zap, Clock3][i] ?? BookOpen;
    return (
      <Collection
        key={list.title}
        {...list}
        icon={<Icon fill={i === 0 ? "currentColor" : "none"} />}
        viewAll={catalogUrl({
          collection: list.id,
          sort: list.id === "recent" ? "recent" : "popular",
        })}
      />
    );
  };
  return (
    <>
      {" "}
      <main id="main">
        <Hero items={featured} explore={explore} listen={setPreview} />
        <div className="wrap content">
          {!collections.length && <p>No stories available yet.</p>}
          {collections[0] && collection(collections[0], 0)}
          <section id="genres">
            <h2>
              <Compass />
              Browse by Genre
            </h2>
            <div className="genres">
              {genres.map((g) => {
                const Icon = genreIcons[g];
                return (
                  <button
                    key={g}
                    onClick={() => router.push(catalogUrl({ genre: g }))}
                  >
                    <Icon />
                    {g}
                  </button>
                );
              })}
            </div>
          </section>
          {collections.slice(1).map((list, i) => collection(list, i + 1))}
          <HowItWorks />
          <section id="offers">
            <h2>
              <Tickets />
              Special Offers
            </h2>
            <div className="offers">
              {offers.map((o) => (
                <button key={o.title} onClick={() => setPanel(o)}>
                  <Image
                    src={o.items[0].media.cover}
                    width={150}
                    height={180}
                    alt=""
                  />
                  <span className="relative">
                    <small>
                      {o.items.length > 1 ? "Story bundle" : "Featured plan"} ·{" "}
                      {o.plan.days} days
                    </small>
                    <strong>{o.title}</strong>
                    <span className="flex items-center gap-3">
                      <b>{rupees(o.plan.pricePaise)}</b>
                      <s>{o.regularPaise && rupees(o.regularPaise)}</s>
                      <ArrowRight size={18} />
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <p className="note mt-4">
              Sample offers only. Checkout is unavailable.
            </p>
          </section>
        </div>
      </main>
      {panel && (
        <Dialog title={panel.title} close={() => setPanel(null)}>
          <p className="text-gold">
            {panel.plan.days} days · {rupees(panel.plan.pricePaise)}
          </p>
          <p className="note mt-2">
            Sample offer only. Purchases are unavailable. Explore the included
            stories below.
          </p>
          {panel.items.map((s) => (
            <button
              key={s.id}
              className="flex items-center gap-4 mt-4 w-full hover:text-gold"
              onClick={() => explore(s)}
            >
              <Image
                width={48}
                height={60}
                className="rounded-md"
                alt=""
                src={s.media.cover}
              />
              {s.title}
              <ChevronRight className="ml-auto" />
            </button>
          ))}
        </Dialog>
      )}
      {preview && (
        <PreviewDialog story={preview} close={() => setPreview(null)} />
      )}
    </>
  );
}
