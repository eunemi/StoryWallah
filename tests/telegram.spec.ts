import { test, expect } from "@playwright/test";
test("Telegram webhook and queue reject untrusted requests", async ({
  request,
}) => {
  const update = await request.post("/api/webhooks/telegram", {
    headers: { "x-telegram-bot-api-secret-token": "invalid" },
    data: { update_id: 1, message: { text: "/start" } },
  });
  expect([401, 503]).toContain(update.status());
  const work = await request.post("/api/telegram/worker", {
    headers: { authorization: "Bearer invalid" },
  });
  expect([401, 503]).toContain(work.status());
  expect((await request.get("/api/telegram/worker")).status()).toBe(405);
});
test("Telegram pairing requires authentication", async ({ page }) => {
  await page.goto("/account/telegram");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Ftelegram/);
  await expect(page.locator('a[href*="?start="]')).toHaveCount(0);
});
