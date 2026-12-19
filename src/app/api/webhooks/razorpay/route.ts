import { createHash } from "node:crypto";
import { z } from "zod";
import { settings } from "@/payments/config";
import { authentic, paymentId, gatewayId } from "@/payments/protocol";
import { payments } from "@/payments/service";
export const runtime = "nodejs";
const limit = 262144;
const reply = (status: number) => new Response(null, { status });
export async function POST(req: Request) {
  const config = settings();
  if (!config) return reply(503);
  const reader = req.body?.getReader();
  if (!reader) return reply(400);
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.length) > limit) {
        await reader.cancel();
        return reply(413);
      }
      parts.push(value);
    }
  } catch {
    return reply(400);
  }
  const raw = Buffer.concat(parts);
  if (
    !authentic(
      raw,
      req.headers.get("x-razorpay-signature") || "",
      config.webhook,
    )
  )
    return reply(401);
  const digest = createHash("sha256").update(raw).digest("hex");
  let data;
  try {
    const { event: kind, payload } = JSON.parse(raw.toString("utf8"));
    if (
      ![
        "payment.captured",
        "payment.failed",
        "order.paid",
        "refund.created",
        "refund.processed",
        "refund.failed",
      ].includes(kind)
    )
      return reply(204);
    const event = z
      .string()
      .regex(/^[\w.-]{1,180}$/)
      .parse(req.headers.get("x-razorpay-event-id") || digest);
    const order =
      kind === "order.paid"
        ? gatewayId.parse(payload.order.entity.id)
        : undefined;
    const r = kind.startsWith("refund.") ? payload.refund.entity : null;
    const pay = order
      ? undefined
      : paymentId.parse(r ? r.payment_id : payload.payment.entity.id);
    const reference = r
      ? z
          .string()
          .regex(/^rfnd_[A-Za-z0-9]+$/)
          .parse(r.id)
      : order || pay!;
    data = { event, digest, kind, reference, order, pay };
  } catch {
    return reply(400);
  }
  try {
    await payments().event(data);
    return reply(204);
  } catch {
    console.error({ event: data.event, kind: data.kind, status: "retry" });
    return reply(503);
  }
}
