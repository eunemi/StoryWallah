"use client";
import Link from "next/link";
import { Play } from "lucide-react";
import { PreviewDialog } from "./Player";
import { useRef, useState, useEffect, type ReactNode } from "react";
import Image from "next/image";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Headphones,
} from "lucide-react";
import { useViewer } from "@/frontend/account/Viewer";
import {
  episodes,
  startingPlan,
  money,
  storyPath,
  discount,
  type Story,
} from "@/shared/domain/catalog";

export function Save({ story }: { story: Story }) {
  const { saved, toggle, busy } = useViewer();
  const active = saved.includes(story.id);
  return (
    <button
      className="round save"
      aria-label={`Save ${story.title} to library`}
      disabled={busy}
      aria-pressed={active}
      onClick={() => toggle(story.id)}
    >
      <Bookmark size={18} fill={active ? "currentColor" : "none"} />
    </button>
  );
}

type StoriesProps = { items: Story[]; onVisit?: () => void };
export function Cards({ items, onVisit }: StoriesProps) {
  const [preview, setPreview] = useState<Story | null>(null);
  return (
    <>
      {items.map((story) => {
        const plan = startingPlan(story);
        const off = plan ? discount(plan) : 0;
        return (
          <article key={story.id} className="card">
            <Link
              href={storyPath(story)}
              onClick={onVisit}
              prefetch={false}
              className="card-link"
            >
              <span className="cover">
                <Image
                  src={story.media.cover}
                  alt={story.media.alt}
                  fill
                  sizes="(max-width:640px) 46vw,(max-width:1023px) 32vw,320px"
                />
                <span>
                  <Headphones size={15} />
                  {episodes(story)}
                  <small>{story.status}</small>
                </span>
              </span>
              <h3>
                <strong>{story.title}</strong>
              </h3>
            </Link>
            <span className="card-info">
              {story.genre} · {story.language}
            </span>
            <div className="price-row">
              {plan ? (
                <span>
                  From <b>{money(plan.priceMinor, plan.currency)}</b>
                </span>
              ) : (
                "Unavailable"
              )}
              {off > 0 && <em>{off}% off</em>}
            </div>
            <div className="card-actions">
              <button
                className="round"
                aria-label={"Preview " + story.title}
                title="Preview"
                onClick={() => setPreview(story)}
              >
                <Play size={15} fill="currentColor" />
              </button>
              <Link href={storyPath(story)} onClick={onVisit} prefetch={false}>
                View Story<span className="sr-only"> — {story.title}</span>{" "}
                <ChevronRight size={16} />
              </Link>
            </div>
            <Save story={story} />
          </article>
        );
      })}
      {preview && (
        <PreviewDialog
          story={preview}
          close={() => setPreview(null)}
          onVisit={onVisit}
        />
      )}
    </>
  );
}
export function Collection({
  items,
  title,
  viewAll,
  icon,
}: StoriesProps & { title: string; viewAll: string; icon: ReactNode }) {
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  useEffect(() => {
    const el = rail.current!;
    const update = () =>
      setEdges({
        start: el.scrollLeft < 2,
        end: el.scrollWidth - el.scrollLeft - el.clientWidth < 2,
      });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [items]);

  function move(direction: number) {
    const el = rail.current!;
    const step =
      el.children[1].getBoundingClientRect().left -
      el.children[0].getBoundingClientRect().left;
    el.scrollBy({ left: direction * step * Math.round(el.clientWidth / step) });
  }
  return (
    <section className="collection" aria-label={title}>
      <div className="section-top">
        <h2>
          {icon}
          {title}
        </h2>
        <div className="flex items-center gap-2">
          <Link
            className="view-all"
            href={viewAll}
            aria-label={"View all " + title}
          >
            View All <ArrowRight size={16} />
          </Link>
          {items.length > 1 && !(edges.start && edges.end) && (
            <div className="rail-controls">
              <button
                className="round"
                onClick={() => move(-1)}
                disabled={edges.start}
                aria-label={"Previous " + title}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                className="round"
                onClick={() => move(1)}
                disabled={edges.end}
                aria-label={"Next " + title}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          )}
        </div>
      </div>
      <div ref={rail} className="rail">
        <Cards items={items} />
      </div>
      {!items.length && <p>No stories in this collection yet.</p>}
    </section>
  );
}
