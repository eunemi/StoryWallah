import "server-only";
import { z } from "zod";

import { checked, minor, currency, trustedRpc } from "./database";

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
