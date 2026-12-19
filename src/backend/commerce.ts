import "server-only";
import { z } from "zod";
import { requireAccount } from "@/auth/server";
import { catalogId, checked, minor, currency, trustedRpc } from "./database";

const coupon = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,40}$/);
const selection = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("plan"),
    id: catalogId,
    key: z.uuid(),
    coupon: coupon.optional(),
    renewal: z.uuid().optional(),
  }),
  z.strictObject({
    kind: z.literal("bundle"),
    id: catalogId,
    key: z.uuid(),
    coupon: coupon.optional(),
  }),
]);

// Internal preparation only. No checkout action or route is registered.
export async function prepareOrder(input: z.input<typeof selection>) {
  const user = await requireAccount();
  const s = checked(selection, input, "order selection");
  return trustedRpc(
    "prepare_order",
    {
      p_user: user.id,
      p_key: s.key,
      p_plan: s.kind === "plan" ? s.id : null,
      p_bundle: s.kind === "bundle" ? s.id : null,
      p_coupon: s.coupon ?? null,
      p_renewal: s.kind === "plan" ? (s.renewal ?? null) : null,
    },
    z.uuid(),
  );
}
export async function couponDiscount(
  code: string,
  slug: string,
  planId: string,
) {
  const user = await requireAccount();
  const { getActivePlan } = await import("./catalog");
  const plan = await getActivePlan(slug, planId);
  if (!plan) return null;
  const amount = await trustedRpc(
    "coupon_quote",
    {
      p_code: checked(coupon, code, "coupon"),
      p_user: user.id,
      p_currency: plan.currency,
      p_plan: planId,
      p_minor: plan.priceMinor,
    },
    minor.nullable(),
  );
  return amount !== null && amount < plan.priceMinor ? amount : null;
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
// before returning a captured event. No adapter is supplied in Phase 04.
export interface PaymentGateway {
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
