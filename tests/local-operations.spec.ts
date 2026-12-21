import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
const {
  SW_CART_STATE: customer,
  SW_MEDIA_STATE: staff,
  SUPABASE_URL: url,
} = process.env;
test.skip(
  !customer ||
    !staff ||
    !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url || ""),
  "Requires synthetic customer and staff states on loopback",
);
async function login(page: Page, state: string) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies(JSON.parse(readFileSync(state, "utf8")).cookies);
}
test("Local staff portal separates customer and owner navigation", async ({
  page,
}) => {
  await login(page, customer!);
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Admin portal" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Staff access required" }),
  ).toBeVisible();
  await expect(page.locator(".desk")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /switch account/ }),
  ).toBeVisible();
  await login(page, staff!);
  await page.goto("/account");
  await page.getByRole("link", { name: "Admin portal" }).click();
  await expect(page.locator(".workspace:visible")).toBeVisible();
  await page.goto("/admin/login?next=%2Fadmin%2Fstories");
  await expect(page).toHaveURL("/admin/stories");
  await expect(page.locator(".workspace:visible")).toBeVisible();
});

test("Local customer isolation, support request and staff reply", async ({
  page,
}) => {
  await login(page, customer!);
  for (const path of ["/admin/automation", "/admin/payments", "/admin/staff"]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();
    await expect(page.locator(".desk")).toHaveCount(0);
  }
  const subject = "Library query " + Date.now();
  await page.goto("/account/support");
  await page.getByRole("textbox", { name: "Subject" }).fill(subject);
  await page
    .getByRole("textbox", { name: "How can we help?" })
    .fill("Where are my stories?");
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText(subject, { exact: false })).toBeVisible();
  await login(page, staff!);
  await page.goto("/admin/tickets?q=" + encodeURIComponent(subject));
  await page.getByRole("button", { name: "Manage", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Response", { exact: true }).fill("Open My Library.");
  await dialog.getByLabel(/Reason/).fill("Help with navigation");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await login(page, customer!);
  await page.goto("/account/support");
  await page.getByText(subject, { exact: false }).click();
  await expect(page.getByText("Open My Library.")).toBeVisible();
});
test("Local staff can upload two audio previews and a banner", async ({
  page,
}) => {
  await login(page, staff!);
  for (const kind of ["banner", "audio"]) {
    await page.goto("/admin/media");
    await page
      .getByRole("button", { name: "Upload media", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Upload as").selectOption(kind);
    const files =
      kind === "audio"
        ? ["public/previews/emperor.mp3", "public/previews/emperor-oath.mp3"]
        : ["public/art/empire.webp"];
    await dialog.locator("input[type=file]").setInputFiles(files);
    await dialog.locator(".consent input").check();
    await dialog
      .getByText("Upload " + files.length + " file", { exact: false })
      .click();
    await expect(dialog.getByText("Uploaded · 100%")).toHaveCount(
      files.length,
      { timeout: 15000 },
    );
  }
});
test("Local admin test notification reaches the intended inbox", async ({
  page,
  request,
}) => {
  test.skip(
    !process.env.HEALTH_CHECK_SECRET ||
      !process.env.TELEGRAM_WORKER_SECRET ||
      !!process.env.TELEGRAM_BOT_TOKEN ||
      !!process.env.RESEND_API_KEY ||
      !!process.env.RAZORPAY_KEY_ID,
    "Use an isolated worker with providers off",
  );
  await login(page, staff!);
  await page.goto("/admin/notifications");
  await page
    .getByRole("combobox", { name: "Notification type", exact: true })
    .selectOption("announcement");
  await page.getByRole("button", { name: "Send test to me" }).click();
  await expect(page.getByText(/Test queued/)).toBeVisible();
  const headers = {
    authorization: "Bearer " + process.env.TELEGRAM_WORKER_SECRET,
  };
  expect(
    (await request.post("/api/telegram/worker", { headers })).status(),
  ).toBe(200);
  expect((await request.get("/api/health", { headers })).status()).toBe(401);
  const probe = { authorization: "Bearer " + process.env.HEALTH_CHECK_SECRET };
  expect((await request.get("/api/health", { headers: probe })).status()).toBe(
    204,
  );
  expect(
    (await request.post("/api/telegram/worker", { headers: probe })).status(),
  ).toBe(401);
  await page.goto("/account/notifications");
  await expect(page.getByText("Test announcement").first()).toBeVisible();
  await page.getByText("Mark as read").first().click();
  await login(page, customer!);
  await page.goto("/account/notifications");
  await expect(page.getByText("Test announcement")).toHaveCount(0);
});
test("Local configured browser mutations require the application origin", async ({
  request,
}) => {
  for (const headers of [{}, { origin: "https://other.invalid" }]) {
    const result = await request.post("/account/settings", {
      headers: headers as Record<string, string>,
      data: {},
    });
    expect(result.status()).toBe(403);
  }
});
test("Local staff publish a draft, see it publicly and archive it", async ({
  page,
}) => {
  const slug = "fixture-" + Date.now();
  const title = "Listening room " + slug;
  await login(page, staff!);
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/admin/stories");
  await page.getByRole("button", { name: "New story" }).click();
  const d = page.getByRole("dialog");
  for (const [label, value] of [
    ["Title", title],
    ["Slug", slug],
    ["Description", "Local publication test"],
    ["Cover", "/art/frost.webp"],
    ["Banner", "/art/empire.webp"],
    ["Category IDs · comma separated", "fantasy"],
  ]) {
    await d.getByLabel(label, { exact: true }).fill(value);
  }
  await d.getByLabel("Visibility").selectOption("draft");
  await d.getByRole("button", { name: "Save", exact: true }).click();
  await expect(d).toHaveCount(0);
  const manage = async (action: string) => {
    await page.goto("/admin/stories?q=" + slug);
    await page.getByRole("button", { name: "Manage", exact: true }).click();
    await d.getByRole("button", { name: action, exact: true }).click();
    await expect(d).toHaveCount(0);
  };
  expect((await page.request.get("/stories/" + slug)).status()).toBe(404);
  await manage("Publish");
  await page.goto("/stories/" + slug);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await manage("Archive");
  expect((await page.request.get("/stories/" + slug)).status()).toBe(404);
});

test("Local staff publish plain text without exposing markup", async ({
  page,
}) => {
  await login(page, staff!);
  await page.goto("/admin/settings?policy=contact");
  const editor = page.locator("#policies:visible");
  const text =
    "Submit a support request through your account. <em>Test content</em>";
  await editor.locator("textarea").fill(text);
  await editor.getByRole("checkbox").check();
  await editor.getByRole("button", { name: "Publish page" }).click();
  await expect(editor.getByRole("status")).toHaveText("Page published.");
  await page.context().clearCookies();
  await page.goto("/policies/contact");
  await expect(page.getByText(text, { exact: true })).toBeVisible();
  await expect(page.locator("main em")).toHaveCount(0);
});
