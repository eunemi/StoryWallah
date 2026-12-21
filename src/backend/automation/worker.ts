import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config, telegramApi, retry, apiError } from "@/backend/telegram/core";
import { drain } from "@/backend/telegram/delivery";
import { settings } from "@/backend/payments/config";
import { payments } from "@/backend/payments/service";
import { work, finish, paused } from "./rpc";
import { render } from "@/shared/automation/templates";

const notice = z.object({
  id: z.uuid(),
  medium: z.enum(["website", "email", "telegram"]),
  recipient: z.string(),
  body: z.string().nullable(),
  template: z.string(),
  attempt: z.number(),
  vars: z.record(z.string(), z.unknown()),
});
async function dispatch() {
  const lease = randomUUID();
  const job = await work(
    "claim",
    { lease },
    z.union([
      notice,
      z.strictObject({ skip: z.literal(true) }),
      z.strictObject({}),
    ]),
  );
  if (!("id" in job)) return "skip" in job;
  // Keep editable promotional copy outside Telegram pending owner review.
  const body =
    job.medium === "telegram" &&
    process.env.TELEGRAM_TEMPLATES_REVIEWED !== "true"
      ? "Your StoryWallah account has an update. Use /access or /expiry to check your listening access."
      : (job.body ?? render(job.template, job.vars));
  const receipt = { lease, body };
  try {
    if (job.medium === "email") {
      const { RESEND_API_KEY: key, NOTIFICATION_FROM: from } = process.env;
      if (!key || !from) {
        await finish("notice", { ...receipt, skip: true });
        return true;
      }
      const sent = await fetch("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key,
          "Idempotency-Key": job.id,
        },
        body: JSON.stringify({
          from,
          to: [job.recipient],
          subject: "StoryWallah · Account update",
          text: body,
        }),
      });
      if (!sent.ok) throw Error("Email delivery failed");
    } else if (job.medium === "telegram") {
      if (!config() || (await paused())) throw Error("Telegram unavailable");
      await telegramApi().sendMessage(Number(job.recipient), body, {
        protect_content: true,
        link_preview_options: { is_disabled: true },
      });
    }
  } catch (e) {
    const delay =
      retry(e) || Math.min(3600, 10 * 2 ** Math.min(job.attempt, 9));
    if (retry(e)) await finish("throttle", { delay });
    const error = apiError(e)
      ? "Telegram " + apiError(e)
      : job.medium + " unavailable";
    await finish("notice", { ...receipt, error, delay });
    console.error({ task: "notification", error, delay });
    return true;
  }
  await finish("notice", receipt);
  return true;
}
async function reconcile() {
  const env = settings();
  if (!env) return false;
  const { id } = await work(
    "payment",
    { mode: env.mode },
    z.object({ id: z.uuid().optional() }),
  );
  if (!id) return false;
  try {
    await payments().reconcile(id);
  } catch {
    await finish("checked", { id, error: "Gateway verification failed" });
    console.error({ task: "payment verification failed" });
    return true;
  }
  await finish("checked", { id });
  return true;
}
export async function runBatch() {
  const tick = await work(
    "tick",
    {},
    z.object({ expired: z.number(), paused: z.boolean() }),
  );
  const concurrency = Math.max(
    1,
    Math.min(8, parseInt(process.env.AUTOMATION_CONCURRENCY || "") || 2),
  );
  const until = Date.now() + 12000;
  async function run(next: () => Promise<boolean>, limit: number) {
    let count = 0;
    while (count < limit && Date.now() < until && (await next())) count++;
    return count;
  }
  const pool = (next: () => Promise<boolean>, limit: number) =>
    Promise.all(
      Array.from({ length: concurrency }, () => run(next, limit)),
    ).then((counts) => counts.reduce((a, b) => a + b, 0));
  const [processed, notifications, checks] = await Promise.all([
    !tick.paused && config() ? pool(async () => (await drain(1)) > 0, 24) : 0,
    pool(dispatch, 48),
    run(reconcile, 8),
  ]);
  await finish("heartbeat", {});
  return { processed, notifications, checks, expired: tick.expired };
}
