"use client";
import { useState } from "react";
import { Play } from "lucide-react";
import { embed } from "@/shared/media/types";
import Image from "next/image";
export function Trailer({
  src,
  poster,
  title = "Story trailer",
  description,
}: {
  src: string;
  poster?: string;
  title?: string;
  description?: string;
}) {
  const [show, open] = useState(false);
  const url = embed(src);
  return (
    <section className="trailer-box">
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {!show ? (
        <button
          type="button"
          onClick={() => {
            document
              .querySelectorAll("audio,video")
              .forEach((v) => (v as HTMLMediaElement).pause());
            open(true);
          }}
        >
          {poster && (
            <Image unoptimized src={poster} width={720} height={405} alt="" />
          )}
          <span>
            <Play size={18} /> Watch trailer
          </span>
        </button>
      ) : (
        <>
          {url ? (
            <iframe
              allowFullScreen
              title={title}
              src={url}
              referrerPolicy="strict-origin-when-cross-origin"
            />
          ) : (
            <video
              controls
              playsInline
              preload="none"
              aria-label={title}
              poster={poster || undefined}
              src={src}
            />
          )}
          <button type="button" onClick={() => open(false)}>
            Close trailer
          </button>
        </>
      )}
    </section>
  );
}
