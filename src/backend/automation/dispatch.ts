import "server-only";
import { apiError, matches, retry } from "@/backend/telegram/core";
import { runBatch } from "@/backend/automation/worker";
export async function POST(req: Request) {
  const worker = process.env.TELEGRAM_WORKER_SECRET;
  if (
    !worker ||
    worker.length < 32 ||
    worker === process.env.TELEGRAM_BOT_TOKEN ||
    worker === process.env.TELEGRAM_WEBHOOK_SECRET ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    return new Response(null, { status: 503 });
  if (!matches(req.headers.get("authorization"), "Bearer " + worker))
    return new Response(null, { status: 401 });
  try {
    return Response.json(await runBatch());
  } catch (e) {
    console.warn({ task: "telegram worker", code: apiError(e) });
    return new Response(null, {
      status: 503,
      headers: { "Retry-After": String(retry(e) || 30) },
    });
  }
}
