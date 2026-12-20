import { readWebhook } from "@/backend/webhook";
import { createHash } from "node:crypto";
import { z } from "zod";
import { settings } from "@/payments/config";
import { authentic, paymentId, gatewayId } from "@/payments/protocol";
import { payments } from "@/payments/service";
export const runtime = "nodejs";
export const maxDuration = 60;

const reply = (status: number) => {
  if (status >= 400)
    console.warn({ event: "webhook_rejected", provider: "razorpay", status });
  return new Response(null, { status });
};
export async function POST(req: Request) {
  const config = settings();
  if (!config) return reply(503);
  const raw = await readWebhook(req);
  if (typeof raw === "number") return reply(raw);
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
        "payment.dispute.created",
        "payment.dispute.won",
        "payment.dispute.lost",
        "payment.dispute.closed",
        "payment.dispute.under_review",
        "payment.dispute.action_required",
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
    const dispute = kind.startsWith("payment.dispute.")
      ? payload.dispute.entity
      : null;
    const r = kind.startsWith("refund.") ? payload.refund.entity : null;
    const pay = order
      ? undefined
      : paymentId.parse(
          dispute
            ? dispute.payment_id
            : r
              ? r.payment_id
              : payload.payment.entity.id,
        );
    const reference = dispute
      ? z
          .string()
          .regex(/^disp_[A-Za-z0-9]+$/)
          .parse(dispute.id)
      : r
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
    console.error({
      event: "payment_webhook_retry",
      kind: data.kind,
      status: "retry",
    });
    return reply(503);
  }
}
