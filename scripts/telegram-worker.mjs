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
try {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { authorization: "Bearer " + key },
    redirect: "error",
    signal: AbortSignal.timeout(59000),
  });
  if (!response.ok) throw Error("Worker unavailable");
  console.log(JSON.stringify(await response.json()));
} catch {
  console.error(
    "Lifecycle request failed. Check the scheduler, application and database logs.",
  );
  process.exitCode = 1;
}
