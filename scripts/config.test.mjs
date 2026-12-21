import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { invalidSettings } from "../src/backend/deployment/config.mjs";
const secret = () => randomBytes(32).toString("hex");
const staging = {
  APP_ENV: "staging",
  VERCEL_ENV: "preview",
  SITE_URL: "https://store.example.org",
  ALLOW_DEMO_CATALOG: "false",
  SUPABASE_URL: "https://fixture.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + secret(),
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_" + secret(),
  AUTH_SECRET: secret(),
  HEALTH_CHECK_SECRET: secret(),
  TELEGRAM_WORKER_SECRET: secret(),
};
test("Hosted builds cannot inherit local or incomplete settings", () => {
  assert.deepEqual(invalidSettings(staging), []);
  for (const [key, value] of Object.entries({
    APP_ENV: "local",
    SITE_URL: "http://localhost:3000",
    TELEGRAM_WORKER_SECRET: staging.HEALTH_CHECK_SECRET,
    SUPABASE_URL: "https://x.example/u",
    ALLOW_DEMO_CATALOG: "true",
    NEXT_PUBLIC_EXAMPLE: staging.AUTH_SECRET,
  })) {
    assert.ok(invalidSettings({ ...staging, [key]: value }).length);
  }
});
test("No live payments without isolated production and independent approvals", () => {
  const production = {
    ...staging,
    VERCEL_ENV: "production",
    APP_ENV: "production",
    RAZORPAY_MODE: "live",
    RAZORPAY_KEY_ID: "rzp_live_" + secret(),
    RAZORPAY_KEY_SECRET: secret(),
    RAZORPAY_WEBHOOK_SECRET: secret(),
    TELEGRAM_BOT_USERNAME: "fixturebot",
    TELEGRAM_BOT_TOKEN: "123:" + secret(),
    TELEGRAM_WEBHOOK_SECRET: secret(),
    LAUNCH_APPROVED: "true",
    RAZORPAY_LIVE_APPROVED: "true",
    TELEGRAM_SALES_REVIEWED: "true",
  };
  assert.deepEqual(invalidSettings(production, true), []);
  for (const key of [
    "LAUNCH_APPROVED",
    "RAZORPAY_LIVE_APPROVED",
    "TELEGRAM_SALES_REVIEWED",
    "TELEGRAM_BOT_TOKEN",
  ]) {
    assert.ok(invalidSettings({ ...production, [key]: "" }).includes(key));
  }
  assert.ok(invalidSettings({ ...production, VERCEL_ENV: "preview" }).length);
  assert.ok(
    invalidSettings({
      ...production,
      RAZORPAY_MODE: "test",
      RAZORPAY_KEY_ID: "rzp_test_" + secret(),
    }).length,
  );
  assert.ok(invalidSettings(staging, true).length);
});
test("Payment and email settings must be complete", () => {
  const testSettings = {
    ...staging,
    RAZORPAY_MODE: "test",
    RAZORPAY_KEY_ID: "rzp_test_" + secret(),
    RAZORPAY_KEY_SECRET: secret(),
    RAZORPAY_WEBHOOK_SECRET: secret(),
  };
  assert.deepEqual(invalidSettings(testSettings), []);
  assert.ok(
    invalidSettings({ ...testSettings, RAZORPAY_MODE: "disabled" }).length,
  );
  assert.ok(
    invalidSettings({ ...staging, NOTIFICATION_FROM: "noreply@example.org" })
      .length,
  );
});
test("Only a Vercel preview can serve a read-only catalog without the secret key", () => {
  const preview = {
    ...staging,
    SITE_URL: undefined,
    VERCEL_URL: "test-store.vercel.app",
    ALLOW_READ_ONLY_PREVIEW: "true",
    SUPABASE_SERVICE_ROLE_KEY: undefined,
    RAZORPAY_MODE: "disabled",
  };
  assert.deepEqual(invalidSettings(preview), []);
  assert.ok(
    invalidSettings({
      ...preview,
      VERCEL_URL: "insecure.example.org",
    }).includes("SITE_URL"),
  );
  assert.ok(
    invalidSettings({
      ...preview,
      APP_ENV: "production",
      VERCEL_ENV: "production",
    }).includes("SUPABASE_SERVICE_ROLE_KEY"),
  );
});
