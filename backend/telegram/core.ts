import "server-only";
import { Api, GrammyError } from "grammy";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { trustedRpc } from "@/backend/database";
import { configured } from "@/backend/auth/config";
export function config() {
  const {
    TELEGRAM_BOT_TOKEN: token,
    TELEGRAM_WEBHOOK_SECRET: secret,
    TELEGRAM_BOT_USERNAME: name,
    TELEGRAM_WORKER_SECRET: worker,
  } = process.env;
  if (
    !configured ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    !token ||
    !name ||
    !/^\w{2,29}bot$/i.test(name) ||
    !secret ||
    !worker ||
    !/^[\w-]{32,256}$/.test(secret) ||
    worker.length < 32 ||
    worker === secret ||
    worker === token ||
    secret === token
  )
    return null;
  return { token, secret, name, worker };
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function matches(input: string | null, key: string) {
  return (
    !!input && timingSafeEqual(Buffer.from(hash(input)), Buffer.from(hash(key)))
  );
}
export function telegramApi() {
  const env = config();
  if (!env) throw Error("Telegram unavailable");
  return new Api(env.token, { timeoutSeconds: 10 });
}
export const apiError = (e: unknown) =>
  e instanceof GrammyError ? e.error_code : 0;
export const retry = (e: unknown) =>
  e instanceof GrammyError ? e.parameters.retry_after : undefined;
export async function tg<T>(op: string, d: object, schema: z.ZodType<T>) {
  return trustedRpc("telegram_service", { op, d }, schema);
}
export const write = (op: string, d: object) => tg(op, d, z.strictObject({}));
export const identity = z.number().int().positive();
export const links = (user: string) =>
  tg(
    "links",
    { user },
    z.object({
      items: z.array(
        z.object({
          eid: z.uuid(),
          channel: z.uuid(),
          chat: z.number().int().negative(),
          tid: identity,
          title: z.string(),
          first_ep: identity,
          last_ep: identity,
          joined: z.boolean(),
        }),
      ),
    }),
  );
export async function permissions(api: Api, chat: number) {
  const [channel, bot] = await Promise.all([api.getChat(chat), api.getMe()]);
  if (
    bot.username?.toLowerCase() !== config()?.name.toLowerCase() ||
    channel.type !== "channel" ||
    channel.id !== chat ||
    channel.username ||
    channel.active_usernames?.length
  )
    return false;
  const admin = await api.getChatMember(chat, bot.id);
  return (
    admin.status === "administrator" &&
    admin.can_invite_users === true &&
    admin.can_restrict_members === true
  );
}
