"use client";
import type { Row } from "@/shared/admin/schema";
import { UploadBox, FilePreview } from "./Upload";
import { privateSrc, embed, type Kind } from "@/shared/media/types";
import { Trailer } from "./Trailer";
type Tracks = Record<string, Row>;
function read(row: Row): Tracks {
  try {
    return JSON.parse(String(row.track_info || "{}")) || {};
  } catch {
    return {};
  }
}
const targets: Partial<Record<Kind, string>> = {
  poster: "cover",
  banner: "banner",
  audio: "audio",
  trailer: "trailer",
  thumbnail: "thumbnail",
};
export function StoryAssets({
  row,
  edit,
}: {
  row: Row;
  edit: (v: Row) => void;
}) {
  const tracks = String(row.audio || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const data = read(row);
  const update = (paths: string[], details = data) =>
    edit({
      ...row,
      audio: paths.join(","),
      track_info: JSON.stringify(
        Object.fromEntries(paths.map((p) => [p, details[p] || {}])),
      ),
    });
  function move(i: number, n: number) {
    const result = tracks.slice();
    result.splice(n, 0, ...result.splice(i, 1));
    update(result);
  }
  const video = String(row.external_url || row.trailer || "");
  return (
    <section className="story-assets">
      <details>
        <summary>Upload artwork, free audio or a trailer</summary>
        <UploadBox
          storyOnly
          onDone={(u) => {
            const key = targets[u.kind];
            if (key === "audio")
              update([...tracks, u.path], {
                ...data,
                [u.path]: { seconds: u.seconds, shown: true },
              });
            else if (key)
              edit({
                ...row,
                [key]: u.path,
                ...(key === "trailer" ? { external_url: "" } : {}),
              });
          }}
        />
      </details>
      <p>
        Use a poster for the cover, a banner for the backdrop and a thumbnail
        for the video. Save this story to attach uploads.
      </p>
      {tracks.map((p, i) => {
        const t = data[p] || {};
        const change = (patch: Row) =>
          update(tracks, { ...data, [p]: { ...t, ...patch } });
        return (
          <details key={p} open>
            <summary>
              {i + 1} · {t.title || "Audio preview"}
            </summary>
            <FilePreview path={p} />
            <div className="editgrid">
              <label>
                Preview title
                <input
                  value={String(t.title || "")}
                  maxLength={180}
                  onChange={(e) => change({ title: e.target.value })}
                />
              </label>
              <label>
                Episode number
                <input
                  type="number"
                  min={1}
                  value={String(t.episode || "")}
                  onChange={(e) => change({ episode: e.target.value || null })}
                />
              </label>
              <label>
                Duration in seconds
                <input
                  type="number"
                  min=".01"
                  step=".01"
                  value={String(t.seconds || "")}
                  onChange={(e) => change({ seconds: e.target.value || null })}
                />
              </label>
              <label>
                Preview description
                <textarea
                  value={String(t.description || "")}
                  maxLength={2000}
                  onChange={(e) => change({ description: e.target.value })}
                />
              </label>
              <label>
                Published
                <input
                  type="checkbox"
                  checked={t.shown !== false}
                  onChange={(e) => change({ shown: e.target.checked })}
                />
              </label>
              <label>
                Full free episode
                <input
                  type="checkbox"
                  checked={!!t.free_episode}
                  onChange={(e) => change({ free_episode: e.target.checked })}
                />
              </label>
            </div>
            <div className="media-buttons">
              <button disabled={!i} onClick={() => move(i, i - 1)}>
                Move up
              </button>
              <button
                disabled={i === tracks.length - 1}
                onClick={() => move(i, i + 1)}
              >
                Move down
              </button>
              <button onClick={() => update(tracks.filter((_, n) => n !== i))}>
                Remove preview
              </button>
            </div>
            <details>
              <summary>Replace this track</summary>
              <UploadBox
                fixed="audio"
                multiple={false}
                onDone={(u) =>
                  update(
                    tracks.map((v, n) => (n === i ? u.path : v)),
                    { ...data, [u.path]: { ...t, seconds: u.seconds } },
                  )
                }
              />
            </details>
          </details>
        );
      })}
      {video && (video.startsWith("/") || embed(video)) && (
        <Trailer
          src={privateSrc(video)}
          poster={privateSrc(String(row.thumbnail || ""))}
          title={String(row.trailer_title || "Trailer")}
          description={String(row.trailer_description || "")}
        />
      )}
      {row.id && (
        <a
          className="text-gold underline"
          target="_blank"
          rel="noopener"
          href={"/admin/preview/" + row.id}
        >
          Preview saved story page ↗
        </a>
      )}
    </section>
  );
}
