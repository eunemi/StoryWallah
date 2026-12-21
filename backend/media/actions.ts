"use server";
import { requireAccount } from "@/backend/auth/server";
import { guard } from "@/backend/admin/server";
import { bucket, task, verify, sweep, bucketName } from "./storage";
import { kinds, validate, type Kind } from "@/shared/media/types";
import { revalidatePath } from "next/cache";
import { z } from "zod";
export async function beginUpload(
  kind: Kind,
  name: string,
  type: string,
  bytes: number,
  approved: boolean,
) {
  const user =
    kind === "avatar" ? await requireAccount() : await guard("media");
  if (
    !kinds.includes(kind) ||
    typeof name !== "string" ||
    name.length > 180 ||
    typeof type !== "string" ||
    approved !== true
  )
    return { error: "Confirm this is authorized free media." };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    return { error: "Storage is not configured." };
  try {
    const { mime, ext } = validate(name, type, bytes, kind);
    if (kind === "avatar" && ext !== "webp")
      return { error: "Avatar must be WebP." };
    const u = await task("reserve", user.id, { name, bytes, kind, mime, ext });
    const key = u.path.slice(1);
    const { data } = await bucket(kind).createSignedUploadUrl(key, {
      upsert: false,
    });
    if (!data) return { error: "Storage signing failed." };
    return {
      id: String(u.id),
      key: String(key),
      bucket: bucketName(kind),
      url: data.signedUrl,
      token: data.token,
      mime,
      endpoint: process.env.SUPABASE_URL + "/storage/v1/upload/resumable/sign",
    };
  } catch (e) {
    return {
      error:
        e instanceof Error &&
        /^(Choose|Hourly|Upload unavailable|File exceeds)/.test(e.message)
          ? e.message
          : "Could not prepare upload.",
    };
  }
}
export async function finishUpload(
  id: string,
  seconds: number | null,
  alt: string,
) {
  const user = await requireAccount();
  try {
    const u = await task("inspect", user.id, { id: z.uuid().parse(id) });
    if (["audio", "trailer"].includes(u.kind))
      z.number().positive().max(86400).parse(seconds);
    await verify(u);
    const result = await task("finish", user.id, {
      id,
      seconds,
      alt: z.string().max(250).parse(alt),
    });
    revalidatePath(u.kind === "avatar" ? "/account" : "/admin/media", "layout");
    return { path: String(result.path), id: String(result.id) };
  } catch {
    return {
      error: "Verification failed. Check the actual format, size and duration.",
    };
  }
}
export async function storageInfo() {
  const { client } = await guard("media");
  const { data, error } = await client.rpc("media_summary");
  if (error) throw Error("Storage summary unavailable");
  return data;
}
export async function limits(vals: Record<string, number>) {
  const { client } = await guard("settings");
  return !(await client.rpc("media_limits", { vals })).error;
}
export async function cleanup() {
  await guard("media");
  return sweep();
}
export async function clearAvatar() {
  const { client } = await requireAccount();
  if ((await client.rpc("remove_avatar")).error)
    throw Error("Could not remove avatar");
  revalidatePath("/account", "layout");
}
