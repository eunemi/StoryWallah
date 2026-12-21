"use client";
import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, FileAudio, Clapperboard } from "lucide-react";
import { beginUpload, finishUpload } from "@/backend/media/actions";
import {
  family,
  kinds,
  validate,
  sizeLabel,
  formats,
  privateSrc,
  type Kind,
} from "@/shared/media/types";
import Image from "next/image";

export type Uploaded = {
  path: string;
  id: string;
  kind: Kind;
  seconds: number | null;
};
type Job = {
  file: File;
  url: string;
  kind: Kind;
  ratio: number;
  x: number;
  y: number;
  alt: string;
  seconds: number | null;
  progress: number;
  status: string;
  error?: string;
  stop?: () => void;
};
const ratios: Record<string, number> = {
  Original: 0,
  "Poster · 2:3": 2 / 3,
  "Cinema · 21:9": 21 / 9,
  "Banner · 16:9": 16 / 9,
  "Category · 1:1": 1,
  "Promotion · 3:1": 3,
};
function crop(w: number, h: number, j: Job) {
  const width = j.ratio ? Math.min(w, h * j.ratio) : w,
    height = j.ratio ? Math.min(h, w / j.ratio) : h;
  return {
    width,
    height,
    left: ((w - width) * j.x) / 100,
    top: ((h - height) * j.y) / 100,
  };
}
async function prepare(j: Job) {
  if (!j.ratio && j.kind !== "avatar") return j.file;
  const image = new window.Image();
  image.src = j.url;
  await image.decode();
  const { left, top, width, height } = crop(
    image.naturalWidth,
    image.naturalHeight,
    j,
  );
  const scale = Math.min(
    1,
    (j.kind === "avatar" ? 512 : 4096) / Math.max(width, height),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas
    .getContext("2d")!
    .drawImage(
      image,
      left,
      top,
      width,
      height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) =>
        b?.type === "image/webp"
          ? resolve(b)
          : reject(Error("WebP encoding unavailable.")),
      "image/webp",
      0.94,
    ),
  );
  return new File([blob], j.file.name.replace(/\.[^.]+$/, ".webp"), {
    type: blob.type,
  });
}
async function send(
  ticket: Extract<Awaited<ReturnType<typeof beginUpload>>, { url: string }>,
  file: File,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  if (file.size > 6 * 1048576) {
    const tus = await import("tus-js-client");
    return new Promise<void>((resolve, reject) => {
      const upload = new tus.Upload(file, {
        endpoint: ticket.endpoint,
        headers: { "x-signature": ticket.token },
        chunkSize: 6 * 1048576,
        storeFingerprintForResuming: false,
        retryDelays: [0, 1000, 3000, 5000],
        metadata: {
          bucketName: ticket.bucket,
          objectName: ticket.key,
          contentType: ticket.mime,
          cacheControl: "3600",
        },
        onError: () => reject(Error("Transfer failed. Retry when connected.")),
        onSuccess: () => resolve(),
        onProgress: (a, b) => progress((100 * a) / b),
      });
      signal.onabort = () => {
        void upload.abort();
        reject(Error("Cancelled"));
      };
      signal.throwIfAborted();
      upload.start();
    });
  }
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", ticket.url);
    xhr.setRequestHeader("Content-Type", ticket.mime);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress((e.loaded / e.total) * 100);
    };
    xhr.onerror = xhr.ontimeout = () =>
      reject(Error("Connection lost. Retry upload."));
    xhr.timeout = 180000;
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(
            Error("Storage rejected the upload. Check the bucket limits."),
          );
    xhr.onabort = () => reject(Error("Cancelled"));
    signal.onabort = () => xhr.abort();
    signal.throwIfAborted();
    xhr.send(file);
  });
}
export function FilePreview({
  path,
  alt = "",
  small = false,
}: {
  path: string;
  alt?: string;
  small?: boolean;
}) {
  const src = privateSrc(path, small);
  if (/\.(mp3|wav|m4a|ogg)$/i.test(path))
    return small ? <FileAudio /> : <audio preload="none" controls src={src} />;
  if (/\.(mp4|webm)$/i.test(path))
    return small ? (
      <Clapperboard />
    ) : (
      <video preload="none" controls playsInline src={src} />
    );
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  return (
    <Image
      unoptimized
      loading="lazy"
      width={360}
      height={240}
      src={src}
      alt={alt}
    />
  );
}
export function UploadBox({
  fixed,
  onDone,
  storyOnly = false,
  multiple = true,
}: {
  fixed?: Kind;
  onDone?: (done: Uploaded) => void;
  multiple?: boolean;
  storyOnly?: boolean;
}) {
  const [kind, setKind] = useState<Kind>(fixed || "poster"),
    [approved, agree] = useState(false),
    [jobs, set] = useState<Job[]>([]),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const router = useRouter(),
    latest = useRef(onDone),
    urls = useRef(new Map<string, AbortController>());
  useEffect(() => {
    latest.current = onDone;
  }, [onDone]);
  useEffect(() => {
    const active = urls.current;
    return () => {
      for (const [url, controller] of active) {
        controller.abort();
        URL.revokeObjectURL(url);
      }
    };
  }, []);
  const update = (j: Job, patch: Partial<Job>) =>
    set((old) => old.map((v) => (v.url === j.url ? { ...v, ...patch } : v)));
  function add(files: FileList) {
    fail("");
    agree(false);
    const next: Job[] = [];
    for (const file of files) {
      if (next.length + jobs.length >= (multiple ? 12 : 1)) {
        fail("Remove a queued item before adding more.");
        break;
      }
      try {
        validate(file.name, file.type, file.size, kind);
        const url = URL.createObjectURL(file);
        urls.current.set(url, new AbortController());
        next.push({
          url,
          file,
          kind,
          x: 50,
          y: 50,
          ratio: kind === "avatar" ? 1 : 0,
          alt: "",
          seconds: null,
          status: "Ready",
          progress: 0,
        });
      } catch (e) {
        fail(file.name + " · " + (e as Error).message);
      }
    }
    set((old) => [...old, ...next]);
  }
  async function run(queue: Job[]) {
    lock(true);
    try {
      for (const j of queue) {
        if (!urls.current.has(j.url)) continue;
        const controller = new AbortController();
        urls.current.set(j.url, controller);
        try {
          update(j, {
            status: "Uploading",
            progress: 0,
            error: "",
            stop: () => controller.abort(),
          });
          if (family(j.kind) !== "image" && !j.seconds)
            throw Error(
              "Wait for playable media metadata or select another file.",
            );
          const file = await prepare(j);
          controller.signal.throwIfAborted();
          const ticket = await beginUpload(
            j.kind,
            file.name,
            file.type,
            file.size,
            approved,
          );
          if (!ticket.url) throw Error(ticket.error);
          await send(ticket, file, controller.signal, (n) =>
            update(j, { progress: Math.round(n) }),
          );
          controller.signal.throwIfAborted();
          update(j, { status: "Verifying", progress: 100 });
          const result = await finishUpload(ticket.id, j.seconds, j.alt);
          if (!result.path) throw Error(result.error);
          update(j, { status: "Uploaded", stop: undefined });
          latest.current?.({
            path: result.path,
            id: result.id,
            kind: j.kind,
            seconds: j.seconds,
          });
        } catch (e) {
          update(j, {
            status: "Retry",
            error: controller.signal.aborted
              ? "Cancelled"
              : (e as Error).message,
            stop: undefined,
          });
        }
      }
    } finally {
      lock(false);
      router.refresh();
    }
  }
  const ready = jobs.filter((j) => j.status === "Ready");
  const accept = Object.keys(formats)
    .filter((x) => formats[x].startsWith(family(kind)))
    .map((x) => "." + x)
    .join(",");
  return (
    <section className="upload-box">
      {!fixed && (
        <label>
          Upload as{" "}
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind)}
          >
            {kinds
              .filter(
                (k) =>
                  k !== "avatar" &&
                  (!storyOnly ||
                    [
                      "poster",
                      "banner",
                      "thumbnail",
                      "audio",
                      "trailer",
                    ].includes(k)),
              )
              .map((k) => (
                <option key={k}>{k}</option>
              ))}
          </select>
        </label>
      )}
      <label
        className="drop-zone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(e.dataTransfer.files);
        }}
      >
        <UploadCloud />
        <strong>Choose files or drop here</strong>
        <span>{accept.replaceAll(",", " · ")}</span>
        <input
          aria-label={"Select " + kind + " files"}
          type="file"
          multiple={multiple}
          accept={accept}
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {jobs.map((j) => {
        const idle = ["Retry", "Ready"].includes(j.status);
        const meta = (e: React.SyntheticEvent<HTMLMediaElement>) => {
          if (Number.isFinite(e.currentTarget.duration))
            update(j, {
              seconds: Math.round(e.currentTarget.duration * 100) / 100,
            });
        };
        return (
          <div key={j.url} className="upload-row">
            <strong>
              {j.file.name} · {sizeLabel(j.file.size)} · {j.kind}
            </strong>
            {family(j.kind) === "image" ? (
              <>
                <div
                  style={{
                    aspectRatio: j.ratio || undefined,
                    maxWidth: j.ratio ? Math.min(380, 220 * j.ratio) : 300,
                  }}
                  className="crop-box"
                >
                  <Image
                    src={j.url}
                    width={380}
                    height={240}
                    unoptimized
                    alt={j.alt || "Selected artwork"}
                    style={{
                      objectPosition: j.x + "% " + j.y + "%",
                      height: j.ratio ? "100%" : "auto",
                    }}
                  />
                </div>
                {idle && (
                  <>
                    {kind !== "avatar" && (
                      <>
                        <label>
                          Crop
                          <select
                            value={j.ratio}
                            onChange={(e) =>
                              update(j, { ratio: +e.target.value })
                            }
                          >
                            {Object.entries(ratios).map(([k, v]) => (
                              <option key={k} value={v}>
                                {k}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Alternative text
                          <input
                            maxLength={250}
                            value={j.alt}
                            onChange={(e) => update(j, { alt: e.target.value })}
                          />
                        </label>
                      </>
                    )}
                    {!!j.ratio &&
                      (["x", "y"] as const).map((axis) => (
                        <label key={axis}>
                          Focal point {axis}
                          <input
                            type="range"
                            value={j[axis]}
                            onChange={(e) =>
                              update(j, { [axis]: +e.target.value })
                            }
                          />
                        </label>
                      ))}
                  </>
                )}
              </>
            ) : j.kind === "audio" ? (
              <audio
                controls
                preload="metadata"
                src={j.url}
                onLoadedMetadata={meta}
              />
            ) : (
              <video
                controls
                playsInline
                preload="metadata"
                src={j.url}
                onLoadedMetadata={meta}
              />
            )}
            <progress max="100" value={j.progress} />
            <span role="status">
              {j.status} · {j.progress}%
            </span>
            {j.error && <p role="alert">{j.error}</p>}
            <div className="media-buttons">
              {j.status === "Uploading" && (
                <button type="button" onClick={j.stop}>
                  Cancel
                </button>
              )}
              {j.status === "Retry" && (
                <button
                  type="button"
                  disabled={busy || !approved}
                  onClick={() => run([j])}
                >
                  Retry
                </button>
              )}
              {j.status !== "Uploading" && j.status !== "Verifying" && (
                <button
                  type="button"
                  onClick={() => {
                    urls.current.delete(j.url);
                    URL.revokeObjectURL(j.url);
                    set((old) => old.filter((x) => x.url !== j.url));
                  }}
                >
                  {idle ? "Remove" : "Dismiss"}
                </button>
              )}
            </div>
          </div>
        );
      })}
      {!!jobs.length && (
        <>
          <label className="consent">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => agree(e.target.checked)}
            />
            {kind === "avatar"
              ? "I can use this image."
              : "Authorized for free use. No paid episodes."}
          </label>
          {!!ready.length && (
            <button
              type="button"
              className="hot"
              disabled={!approved || busy}
              onClick={() => run(ready)}
            >
              Upload {ready.length} {ready.length === 1 ? "file" : "files"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
