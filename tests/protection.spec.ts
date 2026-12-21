import { test, expect } from "@playwright/test";
import { readWebhook } from "../src/backend/webhook";

test("Streaming webhooks are bounded in bytes even without a declared length", async () => {
  const req = new Request("http://localhost/", {
    method: "POST",
    body: "अ".repeat(100000),
  });
  expect(await readWebhook(req)).toBe(413);
  expect(
    await readWebhook(new Request("http://localhost/", { method: "POST" })),
  ).toBe(400);
  const raw = '{"amount": 1500}\n';
  expect(
    await readWebhook(
      new Request("http://localhost/", { method: "POST", body: raw }),
    ),
  ).toEqual(Buffer.from(raw));
});
test("Private responses and operational probes fail closed", async ({
  request,
}) => {
  for (const path of [
    "/account",
    "/checkout",
    "/admin",
    "/admin/login",
    "/api/health",
    "/api/media",
    "/auth/callback?next=//example.org",
  ]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect(r.headers()["x-robots-tag"]).toContain("noindex");
    expect(r.headers()["cache-control"]).toContain("no-store");
    expect(r.headers()["x-content-type-options"]).toBe("nosniff");
    expect(r.headers()["location"] || "").not.toContain("example.org");
    if (path === "/api/health") expect(r.status()).toBe(401);
  }
});
test("Public discovery metadata excludes private paths", async ({
  page,
  request,
}) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  expect(xml).toContain("/stories/god-king-emperor</loc>");
  expect(xml).not.toMatch(/\/(?:account|checkout|orders|admin|cart|login)[/<]/);
  expect(await (await request.get("/robots.txt")).text()).toContain(
    "/sitemap.xml",
  );
  await page.goto("/stories/god-king-emperor");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/stories\/god-king-emperor$/,
  );
  const series = JSON.parse(
    (await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent())!,
  );
  expect(series.name).toBe("God King Emperor");
  expect((await request.get("/stories/no-such-story-111")).status()).toBe(404);
});
