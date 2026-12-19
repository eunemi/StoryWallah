import { apiError, config, matches, retry } from "@/telegram/core";
import { drain } from "@/telegram/delivery";
export const runtime = "nodejs";
export async function POST(req: Request) {
  const env = config();
  if (!env) return new Response(null, { status: 503 });
  if (!matches(req.headers.get("authorization"), "Bearer " + env.worker))
    return new Response(null, { status: 401 });
  try {
    return Response.json({ processed: await drain(12) });
  } catch (e) {
    console.warn({ task: "telegram worker", code: apiError(e) });
    return new Response(null, {
      status: 503,
      headers: { "Retry-After": String(retry(e) || 30) },
    });
  }
}
