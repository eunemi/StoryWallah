import Image from "next/image";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Crown,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Play,
  Tag,
  Swords,
} from "lucide-react";
import { episodes, startingPrice, type Story } from "@/domain/catalog";

interface Props {
  items: Story[];
  explore: (story: Story) => void;
  listen: (story: Story) => void;
}
export function Hero({ items, explore, listen }: Props) {
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();
  const story = items[index];
  if (!story) return null;
  const words = story.title.split(" ");
  const last = words.pop();
  const price = startingPrice(story);
  return (
    <section
      aria-label="Featured stories"
      aria-roledescription="carousel"
      className="hero"
    >
      <div className={story.media.banner ? "art" : "art portrait"}>
        <Image
          key={story.id}
          src={story.media.banner ?? story.media.cover}
          alt=""
          fill
          sizes={
            story.media.banner
              ? "(max-width: 1023px) 1000px, 100vw"
              : "(max-width: 660px) 100vw, 56vw"
          }
          quality={90}
          preload={index === 0}
          loading={index !== 0 ? "eager" : undefined}
        />
      </div>
      <div className="wrap hero-layout">
        <div aria-live="polite" aria-atomic="true">
          <motion.div
            key={story.id}
            initial={index === 0 || reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="eyebrow">
              <Crown size={18} strokeWidth={1.8} /> Featured Story <i />
            </div>
            <h1>
              {words.join(" ")} <span>{last}</span>
            </h1>
            <div className="meta">
              <span>
                <Swords />
                {story.genre}
              </span>
              <span>
                <Headphones />
                {episodes(story)}
              </span>
              {price && (
                <span>
                  <Tag />
                  From <b>{price}</b>
                </span>
              )}
            </div>
            <p>{story.shortDescription || story.description}</p>
          </motion.div>
        </div>
        <div className="hero-actions flex gap-3">
          <button className="btn primary" onClick={() => explore(story)}>
            Explore Story <ArrowRight size={19} />
          </button>
          <button className="btn outline-btn" onClick={() => listen(story)}>
            <Play size={17} fill="currentColor" />
            Listen to Preview
          </button>
        </div>
        {items.length > 1 && (
          <div className="slide-controls">
            <div className="dots">
              {items.map((item, i) => (
                <button
                  key={item.id}
                  aria-label={"Feature " + item.title}
                  aria-pressed={i === index}
                  onClick={() => setIndex(i)}
                />
              ))}
            </div>
            <div className="flex gap-3">
              <button
                className="round"
                aria-label="Previous featured story"
                onClick={() =>
                  setIndex((index + items.length - 1) % items.length)
                }
              >
                <ChevronLeft />
              </button>
              <button
                className="round"
                aria-label="Next featured story"
                onClick={() => setIndex((index + 1) % items.length)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
