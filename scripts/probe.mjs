// Run outside Vercel. Use a dedicated read-only credential and a fixed HTTPS origin.
const { SITE_URL: site, HEALTH_CHECK_SECRET: key } = process.env;
try {
  const url = new URL(site);
  if (
    url.origin !== site ||
    (url.protocol !== "https:" && url.hostname !== "127.0.0.1") ||
    !key ||
    key.length < 32
  )
    throw Error();
  const check = async (path, status, headers = {}) => {
    const started = performance.now();
    const res = await fetch(new URL(path, site), {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
    });
    await res.body?.cancel();
    const ms = Math.round(performance.now() - started);
    console.log(JSON.stringify({ path, status: res.status, ms }));
    if (res.status !== status || ms > 5000) throw Error();
  };
  await check("/", 200);
  await check("/api/health", 401);
  await check("/api/health", 204, { authorization: "Bearer " + key });
} catch {
  console.error("Availability, latency or worker health check failed.");
  process.exitCode = 1;
}
