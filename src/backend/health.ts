import "server-only";
import { z } from "zod";
import { trustedRpc } from "@/backend/database";
import { configured } from "@/backend/auth/config";
import { matches } from "@/backend/telegram/core";
export async function GET(req: Request) {
  const key = process.env.HEALTH_CHECK_SECRET;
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
