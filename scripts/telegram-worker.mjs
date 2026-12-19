import { setTimeout as wait } from "node:timers/promises";

const { SITE_URL: origin, TELEGRAM_WORKER_SECRET: key } = process.env;
function destination() {
  try {
    const url = new URL(origin);
    if (
      url.origin === origin &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(url.hostname)))
    )
      return new URL("/api/telegram/worker", url);
  } catch {}
}
const endpoint = destination();
if (!key || key.length < 32 || !endpoint) {
  console.error(
    "Set SITE_URL and TELEGRAM_WORKER_SECRET before starting the delivery worker.",
  );
  process.exit(1);
}
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    stopping = true;
  });
while (!stopping) {
  let delay = 15000;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: "Bearer " + key },
      redirect: "error",
      signal: AbortSignal.timeout(120000),
    });
    if (response.ok) {
      const { processed } = await response.json();
      if (processed > 0)
        console.log(JSON.stringify({ task: "telegram", processed }));
      if (processed === 12) delay = 1000;
    } else {
      delay =
        Math.max(30, Number(response.headers.get("Retry-After")) || 30) * 1000;
      console.warn(
        JSON.stringify({ task: "telegram", status: response.status, delay }),
      );
    }
  } catch {
    console.warn("Delivery endpoint unavailable. Retrying in 30 seconds.");
    delay = 30000;
  }
  if (!stopping) await wait(delay);
}
