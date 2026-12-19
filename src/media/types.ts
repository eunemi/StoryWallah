export const kinds = [
  "poster",
  "banner",
  "category",
  "promotion",
  "logo",
  "favicon",
  "thumbnail",
  "audio",
  "trailer",
  "avatar",
] as const;
export type Kind = (typeof kinds)[number];
export const formats: Record<string, string> = {
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
};
export const family = (kind: Kind) =>
  kind === "audio" ? "audio" : kind === "trailer" ? "video" : "image";
export function validate(name: string, type: string, size: number, kind: Kind) {
  const ext = name.toLowerCase().split(".").pop() || "";
  const mime = formats[ext];
  if (
    !name.includes(".") ||
    !Object.hasOwn(formats, ext) ||
    !mime.startsWith(family(kind) + "/") ||
    (type &&
      type
        .replace("audio/x-m4a", "audio/mp4")
        .replace("audio/x-wav", "audio/wav") !== mime)
  )
    throw Error(
      "Choose a supported " + family(kind) + " file with a matching extension.",
    );
  const limit = kind === "avatar" ? 5 : family(kind) === "image" ? 15 : 50;
  if (!Number.isSafeInteger(size) || size < 1 || size > limit * 1048576)
    throw Error("Choose a non-empty file up to " + limit + " MiB.");
  return { mime, ext: ext === "jpg" ? "jpeg" : ext };
}
export const sizeLabel = (n: number) =>
  n >= 1048576
    ? (n / 1048576).toFixed(2) + " MiB"
    : Math.ceil(n / 1024) + " KiB";
export const managed = (v: string) =>
  /^\/(art|previews)\/uploads\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(v);
export const privateSrc = (v: string, small = false) =>
  managed(v)
    ? "/api/media?path=" + encodeURIComponent(v) + (small ? "&thumb=1" : "")
    : v;
export const embed = (v: string) => {
  const yt = v.match(
    /^https:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{11})$/,
  );
  if (yt) return "https://www.youtube-nocookie.com/embed/" + yt[1];
  const vm = v.match(/^https:\/\/vimeo\.com\/(\d{5,12})$/);
  return vm ? "https://player.vimeo.com/video/" + vm[1] : null;
};
