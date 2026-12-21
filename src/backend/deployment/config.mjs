// Use only platform-generated origins, never the inbound Host header.
export function appOrigin(env) {
  if (env.SITE_URL) return env.SITE_URL;
  if (
    env.VERCEL_ENV === "preview" &&
    /^[a-z0-9-]+[.]vercel[.]app$/.test(env.VERCEL_URL || "")
  )
    return "https://" + env.VERCEL_URL;
  return "http://localhost:3000";
}

export function catalogPreview(env) {
  return (
    env.APP_ENV === "staging" &&
    env.VERCEL_ENV === "preview" &&
    env.ALLOW_READ_ONLY_PREVIEW === "true" &&
    !env.SUPABASE_SERVICE_ROLE_KEY
  );
}

// Shared by Next startup, CI and the operator preflight. Only names leave this function.
export function invalidSettings(env, launch = false) {
  env = { ...env, SITE_URL: appOrigin(env) };
  const errors = new Set();
  const check = (name, ok) => {
    if (!ok) errors.add(name);
  };
  const stage = env.APP_ENV || "local";
  const hosted =
    env.VERCEL === "1" || !!env.VERCEL_ENV || stage !== "local" || launch;
  const live = env.RAZORPAY_MODE === "live";
  check("APP_ENV", ["local", "staging", "production"].includes(stage));
  if (hosted) check("APP_ENV", stage !== "local");
  if (env.VERCEL_ENV === "preview") check("APP_ENV", stage === "staging");
  if (env.VERCEL_ENV === "production" || launch)
    check("APP_ENV", stage === "production");
  if (launch) check("RAZORPAY_MODE", live);
  for (const k of [
    "AUTH_GOOGLE_ENABLED",
    "TELEGRAM_TEMPLATES_REVIEWED",
    "LAUNCH_APPROVED",
    "TELEGRAM_SALES_REVIEWED",
    "RAZORPAY_LIVE_APPROVED",
    "ALLOW_DEMO_CATALOG",
    "ALLOW_READ_ONLY_PREVIEW",
  ])
    if (env[k] !== undefined) check(k, ["true", "false"].includes(env[k]));
  if (hosted) {
    for (const key of ["SITE_URL", "SUPABASE_URL"]) {
      try {
        const url = new URL(env[key]);
        check(
          key,
          url.origin === env[key] &&
            url.protocol === "https:" &&
            url.hostname.includes(".") &&
            !url.hostname.endsWith(".localhost") &&
            !/^[\d.]+$/.test(url.hostname),
        );
      } catch {
        errors.add(key);
      }
    }
    check("ALLOW_DEMO_CATALOG", env.ALLOW_DEMO_CATALOG === "false");
    check(
      "SUPABASE_PUBLISHABLE_KEY",
      /^sb_publishable_[\w-]{20,}$/.test(env.SUPABASE_PUBLISHABLE_KEY || ""),
    );
    if (catalogPreview(env)) {
      check("RAZORPAY_MODE", env.RAZORPAY_MODE === "disabled");
      check("TELEGRAM_BOT_TOKEN", !env.TELEGRAM_BOT_TOKEN);
    } else
      check(
        "SUPABASE_SERVICE_ROLE_KEY",
        /^(sb_secret_[\w-]{20,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)$/.test(
          env.SUPABASE_SERVICE_ROLE_KEY || "",
        ),
      );
    for (const k of [
      "AUTH_SECRET",
      "TELEGRAM_WORKER_SECRET",
      "HEALTH_CHECK_SECRET",
    ])
      check(k, /^[\w-]{32,256}$/.test(env[k] || ""));
    check("ERROR_MONITORING", (env.ERROR_MONITORING ?? "logs") === "logs");
  }
  check(
    "AUTOMATION_CONCURRENCY",
    /^[1-8]$/.test(env.AUTOMATION_CONCURRENCY ?? "2"),
  );
  if (env.TELEGRAM_SUPPORT)
    check("TELEGRAM_SUPPORT", /^@\w{5,32}$/.test(env.TELEGRAM_SUPPORT));
  if (
    live ||
    env.TELEGRAM_BOT_TOKEN ||
    env.TELEGRAM_BOT_USERNAME ||
    env.TELEGRAM_WEBHOOK_SECRET
  ) {
    check(
      "TELEGRAM_BOT_USERNAME",
      /^\w{2,29}bot$/i.test(env.TELEGRAM_BOT_USERNAME || ""),
    );
    check(
      "TELEGRAM_BOT_TOKEN",
      /^\d+:[\w-]{30,}$/.test(env.TELEGRAM_BOT_TOKEN || ""),
    );
    check(
      "TELEGRAM_WEBHOOK_SECRET",
      /^[\w-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET || ""),
    );
  }
  const mode = env.RAZORPAY_MODE || "disabled";
  check(
    "RAZORPAY_MODE",
    ["disabled", "test", "live"].includes(mode) &&
      !(stage === "production" && mode === "test"),
  );
  if (live) {
    check("APP_ENV", stage === "production");
    for (const k of [
      "RAZORPAY_LIVE_APPROVED",
      "TELEGRAM_SALES_REVIEWED",
      "LAUNCH_APPROVED",
    ])
      check(k, env[k] === "true");
  }
  if (mode !== "disabled") {
    check(
      "RAZORPAY_KEY_ID",
      new RegExp("^rzp_" + mode + "_[A-Za-z0-9]+$").test(
        env.RAZORPAY_KEY_ID || "",
      ),
    );
    check("RAZORPAY_KEY_SECRET", env.RAZORPAY_KEY_SECRET?.length >= 16);
    check("RAZORPAY_WEBHOOK_SECRET", env.RAZORPAY_WEBHOOK_SECRET?.length >= 32);
  } else {
    for (const k of [
      "RAZORPAY_KEY_ID",
      "RAZORPAY_KEY_SECRET",
      "RAZORPAY_WEBHOOK_SECRET",
    ])
      check(k, !env[k]);
  }
  if (env.RESEND_API_KEY || env.NOTIFICATION_FROM) {
    check(
      "NOTIFICATION_FROM",
      /^[^\r\n]+@[^\r\n]+\.[^\r\n]+$/.test(env.NOTIFICATION_FROM || ""),
    );
    check("RESEND_API_KEY", env.RESEND_API_KEY?.startsWith("re_"));
  }
  const seen = new Set();
  for (const k of [
    "SUPABASE_SERVICE_ROLE_KEY",
    "AUTH_SECRET",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_WORKER_SECRET",
    "HEALTH_CHECK_SECRET",
    "TELEGRAM_WEBHOOK_SECRET",
    "RAZORPAY_KEY_SECRET",
    "RAZORPAY_WEBHOOK_SECRET",
    "RESEND_API_KEY",
  ]) {
    if (!env[k]) continue;
    check(k, env[k].trim() === env[k] && !seen.has(env[k]));
    seen.add(env[k]);
  }
  for (const key of Object.keys(env))
    if (key.startsWith("NEXT_PUBLIC_"))
      check(key, ![...seen].some((secret) => env[key]?.includes(secret)));
  return [...errors];
}
