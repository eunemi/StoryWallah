import "server-only";
import { configured, site } from "@/backend/auth/config";
export function settings() {
  const {
    RAZORPAY_MODE: mode,
    RAZORPAY_KEY_ID: key_id,
    RAZORPAY_KEY_SECRET: key_secret,
    RAZORPAY_WEBHOOK_SECRET: webhook,
    RAZORPAY_LIVE_APPROVED: approval,
  } = process.env;
  if (
    !configured ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY ||
    !webhook ||
    !key_secret ||
    webhook === key_secret ||
    !key_id ||
    !["test", "live"].includes(mode || "") ||
    !key_id.startsWith("rzp_" + mode + "_")
  )
    return null;
  if (
    mode === "live" &&
    (approval !== "true" ||
      process.env.APP_ENV !== "production" ||
      process.env.VERCEL_ENV === "preview" ||
      process.env.TELEGRAM_SALES_REVIEWED !== "true" ||
      process.env.LAUNCH_APPROVED !== "true" ||
      !site.startsWith("https://") ||
      process.env.NODE_ENV !== "production")
  )
    return null;
  return { mode: mode!, key_id, key_secret, webhook };
}
export function paymentStatus() {
  const config = settings();
  return config
    ? config.mode === "test"
      ? "Razorpay Test Mode · No real money will be collected."
      : "Secure checkout by Razorpay. Available methods appear when you pay."
    : "Payment gateway not configured. No money will be collected.";
}
