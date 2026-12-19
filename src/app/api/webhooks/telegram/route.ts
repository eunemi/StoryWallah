import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Update } from "grammy/types";
import {
  apiError,
  config,
  matches,
  retry,
  telegramApi,
  tg,
  write,
} from "@/telegram/core";
import { handle } from "@/telegram/bot";
export const runtime = "nodejs";
const reply = (status: number) => new Response(null, { status });
export async function POST(req: Request) {
  const env = config();
  if (!env) return reply(503);
  if (!matches(req.headers.get("x-telegram-bot-api-secret-token"), env.secret))
    return reply(401);
  if (Number(req.headers.get("content-length")) > 262144) return reply(413);
  let update: Update;
  try {
    const raw = await req.text();
    if (raw.length > 262144) return reply(413);
    update = JSON.parse(raw);
    z.number().int().nonnegative().parse(update.update_id);
  } catch {
    return reply(400);
  }
  const d = { update: update.update_id, lease: randomUUID() };
  try {
    const result = await tg(
      "update",
      d,
      z.object({
        done: z.boolean().optional(),
        claimed: z.boolean().optional(),
      }),
    );
    if (!result.claimed) return reply(result.done ? 204 : 503);
    await handle(telegramApi(), update);
    await write("ack", d);
    return reply(204);
  } catch (e) {
    await write("retry", d).catch(() => {});
    console.warn({
      update: d.update,
      code: apiError(e),
      task: "telegram webhook",
    });
    return new Response(null, {
      status: 503,
      headers: { "Retry-After": String(retry(e) || 10) },
    });
  }
}
