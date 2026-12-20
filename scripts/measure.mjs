// Production build on an isolated loopback origin. Never accepts an external target.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const vitals = readFileSync(
  "node_modules/next/dist/compiled/web-vitals/web-vitals.js",
  "utf8",
);
try {
  for (const width of [390, 1440]) {
    const runs = [];
    for (let i = 0; i < 4; i++) {
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 960 },
        reducedMotion: "reduce",
      });
      page.on("pageerror", (e) => console.log(e.message.slice(0, 110)));
      await page.addInitScript({
        content:
          "(()=>{const __dirname='',module={exports:{}};" +
          vitals +
          ";window.auditVitals={};for(const name of ['LCP','CLS','INP'])module.exports['on'+name](metric=>window.auditVitals[name]=metric.value,{reportAllChanges:true})})()",
      });
      await page.goto("http://127.0.0.1:3210/");
      await page
        .locator(".art img:visible")
        .first()
        .evaluate((img) => img.decode());
      await page.waitForTimeout(850);
      for (let n = 0; n < 3; n++) {
        await page.getByRole("button", { name: "Next featured story" }).click();
        await page.waitForTimeout(220);
      }
      const metrics = await page.evaluate(() => {
        if (!window.auditVitals) throw Error("Missing metrics");
        const resources = performance.getEntriesByType("resource");
        const transfer = (re) =>
          Math.round(
            resources
              .filter((r) => re.test(r.name))
              .reduce((sum, r) => sum + r.encodedBodySize, 0) / 1024,
          );
        return {
          ...window.auditVitals,
          ttfb: Math.round(
            performance.getEntriesByType("navigation")[0].responseStart,
          ),
          jsKiB: transfer(/\.js(\?|$)/),
          imagesKiB: transfer(/(_next\/image|\.webp)/),
          fontKiB: transfer(/\.woff2/),
        };
      });
      if (i > 0) runs.push(metrics);
      await page.close();
    }
    const median = Object.fromEntries(
      Object.keys(runs[0]).map((k) => [
        k,
        runs.map((r) => r[k]).sort((a, b) => a - b)[1],
      ]),
    );
    console.log(JSON.stringify({ width, median, runs }));
  }
} finally {
  await browser.close();
}
