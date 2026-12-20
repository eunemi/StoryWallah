// Read-only launch preflight. Never initiates a payment, contacts a provider or prints a value.
const env = process.env;
const failures = new Set();
function check(name, valid) {
  if (!valid) failures.add(name);
}
for (const name of ["SITE_URL", "SUPABASE_URL"]) {
  try {
    const url = new URL(env[name]);
    check(
      name,
      url.origin === env[name] &&
        url.protocol === "https:" &&
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    );
  } catch {
    failures.add(name);
  }
}
const secrets = [
  "AUTH_SECRET",
  "SUPABASE_SERVICE_ROLE_KEY",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WORKER_SECRET",
  "TELEGRAM_WEBHOOK_SECRET",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
];
if (env.RESEND_API_KEY || env.NOTIFICATION_FROM) {
  secrets.push("RESEND_API_KEY");
  check("NOTIFICATION_FROM", !!env.NOTIFICATION_FROM?.includes("@"));
}
for (const name of secrets) {
  const value = env[name];
  check(
    name,
    !!value &&
      value.trim() === value &&
      secrets.every((key) => key === name || env[key] !== value),
  );
}
for (const name of ["AUTH_SECRET", "TELEGRAM_WORKER_SECRET"])
  check(name, env[name]?.length >= 32);
check(
  "SUPABASE_PUBLISHABLE_KEY",
  /^sb_publishable_[\w-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY || ""),
);
check(
  "SUPABASE_SERVICE_ROLE_KEY",
  /^(sb_secret_[\w-]{20,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)$/.test(
    env.SUPABASE_SERVICE_ROLE_KEY || "",
  ),
);
check(
  "TELEGRAM_BOT_USERNAME",
  /^\w{2,29}bot$/i.test(env.TELEGRAM_BOT_USERNAME || ""),
);
check(
  "TELEGRAM_WEBHOOK_SECRET",
  /^[\w-]{32,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET || ""),
);
check("RAZORPAY_MODE", env.RAZORPAY_MODE === "live");
check("RAZORPAY_KEY_ID", env.RAZORPAY_KEY_ID?.startsWith("rzp_live_"));
check("RAZORPAY_LIVE_APPROVED", env.RAZORPAY_LIVE_APPROVED === "true");
check(
  "AUTOMATION_CONCURRENCY",
  /^[1-8]$/.test(env.AUTOMATION_CONCURRENCY ?? "2"),
);
for (const key of Object.keys(env).filter((k) => k.startsWith("NEXT_PUBLIC_")))
  check(key, !secrets.some((k) => env[k] && env[key]?.includes(env[k])));
if (failures.size) {
  console.error(
    "Launch preflight incomplete. Check " +
      [...failures].join(", ") +
      ". Keep payments in test mode until approved.",
  );
  process.exitCode = 1;
} else
  console.log(
    "Launch settings passed local format checks. Provider access and business approvals need independent verification.",
  );
