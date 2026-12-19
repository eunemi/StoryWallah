import "server-only";
import { z } from "zod";

import { checked, minor, currency, trustedRpc } from "./database";

// Checkout is handled exclusively by the server-side cart service.
export interface PaymentProvider {
  readonly name: "razorpay" | "other";
  createPayment(orderId: string): Promise<{ reference: string }>;
  verifyWebhook(
    raw: Uint8Array,
    headers: Headers,
  ): Promise<{ event: string; reference: string }>;
}
const capture = z.strictObject({
  order: z.uuid(),
  gateway: z.string().regex(/^[a-z0-9_-]{1,32}$/),
  transaction: z.string().min(1).max(160),
  event: z.string().min(1).max(180),
  amount: minor.positive(),
  currency,
});
// A future adapter must authenticate the original bytes and reconcile the gateway order
// before returning a captured event. No adapter is supplied in Phase 07.
export interface PaymentGateway extends PaymentProvider {
  verifyCapture(
    body: Uint8Array,
    headers: Headers,
  ): Promise<z.input<typeof capture>>;
}
export async function processCapture(
  gateway: PaymentGateway,
  body: Uint8Array,
  headers: Headers,
) {
  const c = checked(
    capture,
    await gateway.verifyCapture(body, headers),
    "verified capture",
  );
  const created = await trustedRpc(
    "record_capture",
    {
      p_order: c.order,
      p_gateway: c.gateway,
      p_transaction: c.transaction,
      p_event: c.event,
      p_minor: c.amount,
      p_currency: c.currency,
    },
    z.boolean(),
  );
  return { created };
}
export function paymentForReconciliation(orderId: string) {
  return trustedRpc(
    "payment_record",
    { p_order: checked(z.uuid(), orderId, "payment order") },
    z
      .object({
        gateway: z.string(),
        transaction: z.string(),
        minor,
        currency,
        state: z.enum([
          "authorized",
          "captured",
          "failed",
          "partially_refunded",
          "refunded",
        ]),
        reconciledAt: z.string().nullable(),
      })
      .nullable(),
  );
}
const channelUser = z.strictObject({ user: z.uuid(), channel: z.uuid() });
// Worker-only checks. Never return channel identifiers or invitations to a client.
export function hasChannelAccess(user: string, channel: string) {
  const c = checked(channelUser, { user, channel }, "access check");
  return trustedRpc(
    "channel_access",
    { p_user: c.user, p_channel: c.channel },
    z.boolean(),
  );
}
export function activateVerifiedJoin(
  entitlement: string,
  user: string,
  channel: string,
) {
  const c = checked(channelUser, { user, channel }, "membership");
  return trustedRpc(
    "activate_join",
    {
      p_entitlement: checked(z.uuid(), entitlement, "entitlement"),
      p_user: c.user,
      p_channel: c.channel,
    },
    z.boolean(),
  );
}
