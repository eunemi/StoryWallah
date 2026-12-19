import "server-only";
import { cookies, headers } from "next/headers";
import { createHash } from "node:crypto";
import { z } from "zod";
import { session } from "@/auth/server";
import { cookieOptions, demoMode, configured } from "@/auth/config";
import { trustedRpc } from "@/backend/database";
import { command, result, type Result, type Command } from "./model";

export const guestKey = "sw-cart";
export async function cart(input: Command, write = false): Promise<Result> {
  const parsed = command.safeParse(input);
  if (!parsed.success)
    return {
      failure:
        "Invalid request. Check the selection, coupon or policy acknowledgement.",
    };
  const { op, ...args } = parsed.data;
  if (demoMode) return (await import("./demo")).preview(parsed.data, write);
  if (!configured || !process.env.SUPABASE_SERVICE_ROLE_KEY)
    return {
      failure: "Shopping is unavailable until the server connects to Supabase.",
    };
  try {
    const user = await session();
    if (!user && ["place", "cancel", "renew"].includes(op))
      return { failure: "Sign in again to continue." };
    const jar = await cookies();
    const guest = z.uuid().safeParse(jar.get(guestKey)?.value).data;
    const ip = (await headers()).get("x-real-ip") || "unknown";
    const actor_key = createHash("sha256")
      .update(process.env.AUTH_SECRET! + ip)
      .digest("hex");
    const response = await trustedRpc(
      "cart_service",
      { who: user?.id ?? null, guest: guest ?? null, op, args, actor_key },
      result,
    );
    if (write) {
      if (user && guest && !response.failure) jar.delete(guestKey);
      else if (response.guest)
        jar.set(guestKey, response.guest, {
          ...cookieOptions,
          maxAge: 7 * 86400,
        });
    }
    return {
      quote: response.quote,
      order: response.order,
      notice: response.notice,
      rejected: response.rejected,
      failure: response.failure,
    };
  } catch {
    return {
      failure:
        "The cart could not be updated. Refresh to check your latest order or try again.",
    };
  }
}
export function paymentStatus() {
  return process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET &&
    process.env.RAZORPAY_WEBHOOK_SECRET
    ? "Gateway credentials present. Live payments remain disabled."
    : "Payment gateway not configured. No money will be collected.";
}
