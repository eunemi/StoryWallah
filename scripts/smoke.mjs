// Read-only preview smoke tests. Never log, persist or forward the share parameter.
import { chromium } from "playwright";
const entry = new URL(process.env.PREVIEW_URL);
if (
  entry.protocol !== "https:" ||
  !entry.hostname.endsWith(".vercel.app") ||
  entry.username ||
  entry.password
)
  throw Error("Vercel preview required");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
let step = "protected preview sign-in";
try {
  const page = await browser.newPage();
  await page.goto(entry.href, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.waitForURL((url) => url.origin === entry.origin && !url.search, {
    timeout: 10000,
  });
  const errors = [];
  page.on("pageerror", () => errors.push("browser"));
  for (const [width, height] of [
    [375, 812],
    [820, 1180],
    [1280, 800],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const path of [
      "/",
      "/stories",
      "/stories/god-king-emperor",
      "/policies/contact",
      "/login",
      "/admin/login",
    ]) {
      step = width + " " + path;
      const response = await page.goto(entry.origin + path, {
        waitUntil: "domcontentloaded",
      });
      if (
        response?.status() !== 200 ||
        new URL(page.url()).origin !== entry.origin
      )
        throw Error();
      await page.locator("h1:visible").first().waitFor({ timeout: 8000 });
      await page.evaluate(() => document.fonts.ready);
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        )
      )
        throw Error();
      if (path === "/" && !(await page.title()).includes("StoryWallah"))
        throw Error();
      console.log(
        JSON.stringify({
          width,
          path,
          status: response.status(),
          ttfb: await page.evaluate(() =>
            Math.round(
              performance.getEntriesByType("navigation")[0].responseStart,
            ),
          ),
        }),
      );
    }
  }
  step = "protected routes";
  const health = await page.request.get(entry.origin + "/api/health", {
    maxRedirects: 0,
  });
  if (health.status() !== 401) throw Error();
  // Next may stream the anonymous redirect in a 200 document.
  await page.goto(entry.origin + "/admin", { waitUntil: "domcontentloaded" });
  await page.waitForURL(
    (url) =>
      url.origin === entry.origin &&
      url.pathname === "/admin/login" &&
      url.searchParams.get("next") === "/admin",
    { timeout: 12000 },
  );
  if (await page.locator(".workspace").count()) throw Error();
  await page.locator("#email:visible").first().waitFor({ timeout: 8000 });
  console.log("Protected routes verified");
  step = "browser errors " + errors.length;
  if (errors.length) throw Error();
  console.log("Preview checks passed");
} catch {
  console.error("Preview check failed at " + step);
  process.exitCode = 1;
} finally {
  await browser.close();
}
