"use client";
import { createPortal } from "react-dom";
import {
  createContext,
  useContext,
  useCallback,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { useRef, useState, useEffect, type CSSProperties } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  AudioLines,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import {
  storyPath,
  type Story,
  type AudioPreview,
} from "@/shared/domain/catalog";
import { Dialog } from "./Dialogs";

const clock = (seconds: number) =>
  Math.floor(seconds / 60) +
  ":" +
  String(Math.floor(seconds % 60)).padStart(2, "0");
type Slot = { node: HTMLDivElement; tracks: AudioPreview[]; autoPlay: boolean };
const Mount = createContext<(slot: Slot) => () => void>(() => () => {});
export function Playback({ children }: { children: ReactNode }) {
  type Entry = Slot & { key: string; mini: boolean; active: boolean };
  const [entries, set] = useState<Entry[]>([]);
  const mount = useCallback((next: Slot) => {
    const key = JSON.stringify([next.autoPlay, next.tracks.map((t) => t.url)]);
    set((list) => [
      ...list.filter((e) => e.key !== key),
      {
        ...next,
        key,
        mini: false,
        active: list.some((e) => e.key === key && e.active),
      },
    ]);
    return () =>
      set((list) =>
        list.flatMap((e) => {
          if (e.node !== next.node) return [e];
          return !e.autoPlay && e.active ? [{ ...e, mini: true }] : [];
        }),
      );
  }, []);
  return (
    <Mount.Provider value={mount}>
      {children}
      {entries.map(({ key, active, ...slot }) => (
        <Deck
          key={key}
          {...slot}
          activate={() => {
            if (!active)
              set((list) =>
                list
                  .filter((e) => e.key === key || !e.mini)
                  .map((e) => ({ ...e, active: e.key === key })),
              );
          }}
          close={() => set((list) => list.filter((e) => e.key !== key))}
        />
      ))}
    </Mount.Provider>
  );
}
export function Player({
  tracks,
  autoPlay = false,
}: {
  tracks: AudioPreview[];
  autoPlay?: boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  const mount = useContext(Mount);
  useLayoutEffect(
    () => mount({ node: node.current!, tracks, autoPlay }),
    [mount, tracks, autoPlay],
  );
  return <div className="deck-slot" ref={node} />;
}
function Deck({
  tracks,
  autoPlay,
  node,
  mini,
  activate,
  close,
}: Slot & { mini: boolean; activate: () => void; close: () => void }) {
  const [started, start] = useState(false);
  const [loading, wait] = useState(false);
  const [retry, reset] = useState(0);
  const [index, setIndex] = useState(0);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const ref = useRef<HTMLAudioElement>(null);
  const track = tracks[index];
  const previousVolume = useRef(1);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pauseOther = (event: Event) => {
      if (event.target instanceof HTMLMediaElement && event.target !== el)
        el.pause();
    };
    document.addEventListener("play", pauseOther, true);
    return () => {
      document.removeEventListener("play", pauseOther, true);
      el.pause();
    };
  }, [track, failed, retry]);
  function toggle() {
    const audio = ref.current;
    if (!audio) return;
    if (audio.paused)
      audio.play().catch((error) => {
        if (error.name !== "AbortError") setFailed(true);
      });
    else audio.pause();
  }
  function changeVolume(value: number) {
    if (!ref.current) return;
    if (value > 0) previousVolume.current = value;
    ref.current.volume = value;
    ref.current.muted = value === 0;
    setVolume(value);
  }
  function choose(i: number) {
    setIndex(i);
    setPlaying(false);
    setTime(0);
    setDuration(0);
    setFailed(false);
    wait(false);
  }
  const controls = (
    <div className="deck">
      <div className="deck-top">
        <div className="flex items-center gap-2 font-bold">
          <AudioLines className="text-gold" size={20} />
          Free preview
        </div>
        {tracks.length === 1 && track?.title && <span>{track.title}</span>}
        {tracks.length > 1 && (
          <select
            value={index}
            aria-label="Preview track"
            onChange={(e) => {
              choose(Number(e.target.value));
            }}
          >
            {tracks.map((t, i) => (
              <option key={i} value={i}>
                {i + 1}. {t.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {!track?.url ? (
        <p role="status">Audio preview unavailable.</p>
      ) : (
        <>
          <p className="deck-note">
            {[
              track.freeEpisode ? "Free episode" : null,
              track.episode ? "Episode " + track.episode : null,
              track.language,
              track.narrator,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {track.description && <p>{track.description}</p>}
          {loading && <span role="status">Buffering…</span>}
          {tracks.length === 1 && track?.title && <span>{track.title}</span>}
          {tracks.length > 1 && (
            <div className="media-buttons">
              <button disabled={!index} onClick={() => choose(index - 1)}>
                Previous preview
              </button>
              <button
                disabled={index === tracks.length - 1}
                onClick={() => choose(index + 1)}
              >
                Next preview
              </button>
            </div>
          )}
          {failed ? (
            <p role="alert">
              Audio couldn’t load.{" "}
              <button
                className="underline"
                onClick={() => {
                  reset((n) => n + 1);
                  setTime(0);
                  setDuration(0);
                  setPlaying(false);
                  setFailed(false);
                }}
              >
                Retry
              </button>
            </p>
          ) : (
            <>
              <div className="transport">
                <button
                  className="round play"
                  aria-label={playing ? "Pause preview" : "Play preview"}
                  onClick={toggle}
                >
                  {playing ? (
                    <Pause fill="currentColor" size={18} />
                  ) : (
                    <Play fill="currentColor" size={18} />
                  )}
                </button>
                <span>{clock(time)}</span>
                <input
                  type="range"
                  min="0"
                  max={duration || 1}
                  disabled={!duration}
                  step=".05"
                  style={
                    {
                      "--fill": duration ? (100 * time) / duration + "%" : "0%",
                    } as CSSProperties
                  }
                  value={time}
                  aria-label="Seek preview"
                  aria-valuetext={clock(time) + " of " + clock(duration)}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    if (ref.current) ref.current.currentTime = t;
                    setTime(t);
                  }}
                />
                <span>{clock(duration)}</span>
              </div>
              <div className="deck-options">
                <button
                  className="icon-btn"
                  aria-label="Replay from start"
                  onClick={() => {
                    if (ref.current) {
                      ref.current.currentTime = 0;
                      if (ref.current.paused) toggle();
                    }
                  }}
                >
                  <RotateCcw size={17} />
                </button>
                <button
                  className="icon-btn"
                  aria-label={volume ? "Mute" : "Unmute"}
                  onClick={() =>
                    changeVolume(volume ? 0 : previousVolume.current)
                  }
                >
                  {volume ? <Volume2 size={18} /> : <VolumeX size={18} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  aria-label="Volume"
                  style={{ "--fill": 100 * volume + "%" } as CSSProperties}
                  value={volume}
                  onChange={(e) => changeVolume(Number(e.target.value))}
                />
                <select
                  aria-label="Playback speed"
                  value={rate}
                  onChange={(e) => {
                    const r = Number(e.target.value);
                    if (ref.current) ref.current.playbackRate = r;
                    setRate(r);
                  }}
                >
                  {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          {track.transcript && (
            <details>
              <summary>Transcript</summary>
              <p>{track.transcript}</p>
            </details>
          )}
        </>
      )}
    </div>
  );
  return (
    <>
      {track?.url && !failed && (
        <audio
          key={index + "-" + retry}
          ref={ref}
          src={track.url}
          preload="metadata"
          autoPlay={autoPlay}
          onWaiting={() => wait(true)}
          onCanPlay={() => wait(false)}
          onPlaying={(event) => {
            activate();
            start(true);
            wait(false);
            const length = event.currentTarget.duration;
            if (Number.isFinite(length)) setDuration(length);
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onLoadedMetadata={(e) => {
            const a = e.currentTarget;
            a.playbackRate = rate;
            a.volume = volume;
            a.muted = volume === 0;
            setDuration(Number.isFinite(a.duration) ? a.duration : 0);
          }}
          onDurationChange={(e) => {
            if (Number.isFinite(e.currentTarget.duration))
              setDuration(e.currentTarget.duration);
          }}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onError={() => {
            wait(false);
            setFailed(true);
          }}
        />
      )}
      {!mini
        ? createPortal(controls, node)
        : started &&
          track && (
            <aside className="mini-audio" aria-label="Preview player">
              <button
                aria-label={playing ? "Pause preview" : "Play preview"}
                onClick={toggle}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <div>
                <strong>{track.title}</strong>
                <small>
                  {failed
                    ? "Playback unavailable"
                    : loading
                      ? "Buffering…"
                      : clock(time) + " / " + clock(duration)}
                </small>
                <input
                  aria-label="Seek preview"
                  type="range"
                  max={duration || 1}
                  step=".1"
                  value={time}
                  onChange={(e) => {
                    if (ref.current)
                      ref.current.currentTime = Number(e.target.value);
                  }}
                />
              </div>
              <button
                aria-label="Close player"
                onClick={() => {
                  ref.current?.pause();
                  close();
                }}
              >
                ×
              </button>
            </aside>
          )}
    </>
  );
}

export function PreviewDialog({
  story,
  close,
  onVisit,
}: {
  story: Story;
  close: () => void;
  onVisit?: () => void;
}) {
  return (
    <Dialog title={story.title} close={close}>
      <Player tracks={story.media.previews} autoPlay />
      <Link
        href={storyPath(story)}
        className="btn primary mt-5"
        onClick={() => {
          close();
          onVisit?.();
        }}
      >
        View Story
      </Link>
    </Dialog>
  );
}
