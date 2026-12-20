import { readWebhook } from "@/backend/webhook";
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
export const maxDuration = 60;
const reply = (status: number) => {
  if (status >= 400)
    console.warn({ event: "webhook_rejected", provider: "telegram", status });
  return new Response(null, { status });
};
export async function POST(req: Request) {
  const env = config();
  if (!env) return reply(503);
  if (!matches(req.headers.get("x-telegram-bot-api-secret-token"), env.secret))
    return reply(401);
  const raw = await readWebhook(req);
  if (typeof raw === "number") return reply(raw);
  let update: Update;
  try {
    update = JSON.parse(raw.toString("utf8"));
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
      event: "telegram_webhook_retry",
      code: apiError(e),
      task: "telegram webhook",
    });
    return new Response(null, {
      status: 503,
      headers: { "Retry-After": String(retry(e) || 10) },
    });
  }
}
