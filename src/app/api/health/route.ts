import { z } from "zod";
import { trustedRpc } from "@/backend/database";
import { configured } from "@/auth/config";
import { matches } from "@/telegram/core";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const key = process.env.TELEGRAM_WORKER_SECRET;
  const reply = (status: number) =>
    new Response(null, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (
    !key ||
    key.length < 32 ||
    !matches(req.headers.get("authorization"), "Bearer " + key)
  )
    return reply(401);
  if (!configured) return reply(503);
  try {
    return reply(
      (await trustedRpc("service_health", {}, z.boolean())) ? 204 : 503,
    );
  } catch {
    return reply(503);
  }
}
