import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
export function authentic(
  body: Uint8Array | string,
  signature: string,
  key: string,
) {
  return (
    !!key &&
    /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(
      createHmac("sha256", key).update(body).digest(),
      Buffer.from(signature, "hex"),
    )
  );
}
export const gatewayId = z.string().regex(/^order_[a-zA-Z0-9]{1,64}$/);
export const paymentId = z.string().regex(/^pay_[a-zA-Z0-9]{1,64}$/);
export const callback = z.object({
  razorpay_order_id: gatewayId,
  razorpay_payment_id: paymentId,
  razorpay_signature: z.string().length(64),
});
export function verifyCallback(order: string, raw: unknown, secret: string) {
  const c = callback.parse(raw);
  if (
    c.razorpay_order_id !== order ||
    !authentic(
      order + "|" + c.razorpay_payment_id,
      c.razorpay_signature,
      secret,
    )
  )
    throw Error("Signature rejected");
  return c.razorpay_payment_id;
}
export const amount = z.number().int().positive();
export const purchase = z.object({
  id: z.uuid(),
  gateway: gatewayId.nullable(),
  fresh: z.boolean(),
  amount,
  currency: z.string().regex(/^[A-Z]{3}$/),
  attempt: z.string(),
});
export type Purchase = z.infer<typeof purchase>;
export const payment = z.object({
  id: paymentId,
  order_id: gatewayId,
  amount,
  currency: z.string(),
  status: z.enum(["created", "authorized", "failed", "captured", "refunded"]),
  captured: z.boolean().nullish(),
  method: z.string().max(50).nullish(),
  created_at: z.number(),
  amount_refunded: z.number().int().nonnegative().optional(),
});
export const refund = z.object({
  payment_id: paymentId,
  id: z.string().regex(/^rfnd_[a-zA-Z0-9]+$/),
  amount,
  currency: z.string(),
  status: z.enum(["pending", "processed", "failed"]),
  receipt: z.string().nullish(),
});
export function reconcile(
  o: Purchase,
  raw: unknown,
  refunds: unknown[],
  expected?: string,
) {
  const p = payment.parse(raw);
  if (
    !o.gateway ||
    o.gateway !== p.order_id ||
    o.currency !== p.currency ||
    o.amount !== p.amount ||
    (expected && expected !== p.id)
  )
    throw Error("Payment mismatch");
  const captured = p.status === "captured" || p.status === "refunded";
  if (captured && p.captured !== true) throw Error("Capture unconfirmed");
  const rows = refund.array().parse(refunds);
  if (
    rows.some((r) => r.payment_id !== p.id || r.currency !== p.currency) ||
    new Set(rows.map((r) => r.id)).size !== rows.length
  )
    throw Error("Refund mismatch");
  const total = rows.reduce(
    (sum, r) => sum + (r.status === "processed" ? r.amount : 0),
    0,
  );
  const reserved =
    total +
    rows.reduce((sum, r) => sum + (r.status === "pending" ? r.amount : 0), 0);
  if (
    reserved > o.amount ||
    reserved < (p.amount_refunded ?? 0) ||
    (p.status === "refunded" && total !== o.amount)
  )
    throw Error("Refunds not synchronized");
  return {
    state: captured ? "captured" : p.status,
    payment: p.id,
    method: p.method,
    refunds: rows,
  };
}
