import "server-only";
import { createClient } from "@supabase/supabase-js";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { session } from "@/backend/auth/server";
import { managed } from "@/shared/media/types";

function checkedStorageUrl(value: string) {
  const url = new URL(value);
  if (
    url.origin !== process.env.SUPABASE_URL ||
    url.username ||
    url.password ||
    !url.pathname.startsWith("/storage/v1/object/sign/")
  )
    throw Error("Invalid storage path");
  return url.href;
}
export function backend() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !process.env.SUPABASE_URL)
    throw Error("Storage credentials missing");
  return createClient(process.env.SUPABASE_URL, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
export async function task(op: string, who: string | null, data: object) {
  const result = await backend().rpc("media_task", { op, who, data });
  if (result.error)
    throw Error(
      ["Hourly upload limit reached", "File exceeds configured limit"].includes(
        result.error.message,
      )
        ? result.error.message
        : "Upload unavailable or permission denied.",
    );
  return result.data;
}
export const bucketName = (kind: string) =>
  kind === "avatar" ? "sw-avatars" : "sw-media";
export const bucket = (kind: string) =>
  backend().storage.from(bucketName(kind));
export async function verify(u: {
  kind: string;
  path: string;
  bytes: number;
  mime: string;
}) {
  const store = bucket(u.kind),
    key = u.path.slice(1);
  const { data } = await store.createSignedUrl(key, 90);
  if (!data) throw Error("File could not be inspected.");
  const image = u.mime.startsWith("image/");
  const response = await fetch(checkedStorageUrl(data.signedUrl), {
    redirect: "error",
    cache: "no-store",
    headers: image ? {} : { Range: "bytes=0-" + Math.min(65535, u.bytes - 1) },
    signal: AbortSignal.timeout(20000),
  });
  const total = Number(
    response.headers.get("content-range")?.split("/")[1] ||
      response.headers.get("content-length"),
  );
  const length = Number(response.headers.get("content-length"));
  if (
    !response.ok ||
    total !== u.bytes ||
    response.headers.get("content-type")?.split(";")[0] !== u.mime ||
    !length ||
    length > (image ? 15728640 : 65536)
  ) {
    await response.body?.cancel();
    throw Error("Storage size or type mismatch.");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = await fileTypeFromBuffer(bytes);
  if (
    !actual ||
    actual.mime
      .replace("audio/x-m4a", "audio/mp4")
      .replace("audio/x-wav", "audio/wav") !== u.mime
  )
    throw Error("File signature does not match its type.");
  if (image) {
    const thumb = await sharp(bytes, { limitInputPixels: 40000000 })
      .rotate()
      .resize(360, 360, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    if (u.kind !== "avatar") {
      const { error } = await store.upload("thumbs/" + key + ".webp", thumb, {
        contentType: "image/webp",
        upsert: true,
      });
      if (error) throw Error("Thumbnail generation failed.");
    }
  }
}
export async function deliver(path: string, priv = false, small = false) {
  const deny = () =>
    new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  if (!managed(path)) return deny();
  const viewer = priv ? await session() : null;
  if (priv && !viewer) return deny();
  try {
    const kind = await task("read", viewer?.id ?? null, { path });
    if (!kind) return deny();
    const key = path.slice(1);
    const { data } = await bucket(kind).createSignedUrl(
      small && !["audio", "trailer", "avatar"].includes(kind)
        ? "thumbs/" + key + ".webp"
        : key,
      priv ? 90 : 300,
    );
    if (!data) return deny();
    // Next's local image optimizer rejects redirects. Stream verified public artwork only.
    if (!priv && kind !== "audio" && kind !== "trailer") {
      const file = await fetch(checkedStorageUrl(data.signedUrl), {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      const mime = file.headers.get("content-type")?.split(";")[0];
      if (
        !file.ok ||
        !mime ||
        !["image/webp", "image/png", "image/jpeg", "image/avif"].includes(mime)
      )
        return deny();
      return new Response(file.body, {
        headers: {
          "Content-Type": mime,
          "Cache-Control": "public, max-age=300",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        },
      });
    }
    return new Response(null, {
      status: 307,
      headers: {
        Location: checkedStorageUrl(data.signedUrl),
        "Cache-Control": priv ? "private, no-store" : "public, max-age=60",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return deny();
  }
}
export async function sweep() {
  const files = await task("sweep", null, {});
  let removed = 0;
  for (const u of files) {
    const key = u.path.slice(1);
    const { error } = await bucket(u.kind).remove([
      key,
      "thumbs/" + key + ".webp",
    ]);
    if (!error) {
      await task("cleaned", null, { id: u.id });
      removed++;
    }
  }
  return removed;
}
