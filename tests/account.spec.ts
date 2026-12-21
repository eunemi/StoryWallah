import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { status, type Access } from "../src/shared/account/model";

const protectedPaths = [
  "/account",
  "/account/library",
  "/account/telegram",
  "/account/orders",
  "/account/settings",
  "/account/saved",
  "/account/support",
];
test("Guests and invalid cookies cannot open account pages", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      url: "http://127.0.0.1:3210",
      name: "sb-127-auth-token",
      value: "invalid",
    },
  ]);
  for (const path of protectedPaths) {
    await page.goto(path);
    await expect(page).toHaveURL("/login?next=" + encodeURIComponent(path));
    await expect(page.locator(".account-content")).toHaveCount(0);
  }
  await page.goto("/auth/callback?next=https%3A%2F%2Fexample.com");
  await expect(page).toHaveURL("/login?error=callback&next=%2Faccount");
  await page.goto("/login?next=%2F%2Fevil.invalid");
  await expect(
    page.getByRole("link", { name: "Create account", exact: true }),
  ).toHaveAttribute("href", "/register?next=%2Faccount");
  await page.goto(
    "/login?next=" +
      encodeURIComponent("/stories/god-king-emperor?plan=unknown"),
  );
  await expect(page.locator(".intent")).toHaveCount(0);
  await page.goto("/reset-password");
  await expect(page.getByText("Request a new link")).toBeVisible();
  await expect(page.locator("#password")).toHaveCount(0);
});
test("Session-free forms and purchase return path", async ({ page }) => {
  await page.goto("/stories/god-king-emperor");
  await page.getByRole("radio").last().check();
  await page.getByText("Buy access").filter({ visible: true }).click();
  await page.getByText("Sign in with this plan").click();
  await expect(page.locator(".intent")).toContainText("₹289");
  await page.getByRole("link", { name: "Create account", exact: true }).click();
  await expect(page.locator(".intent")).toContainText("Extended pass");
  await page.getByLabel("Show new password").click();
  await expect(page.locator("#password")).toHaveAttribute("type", "text");
  await page.getByLabel("Hide new password").click();
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
  if (!process.env.SUPABASE_URL) {
    await expect(page.locator(".auth-form .primary:visible")).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toHaveCount(0);
  }
});
test("Expiry takes precedence for lapsed active access", () => {
  const record = {
    status: "active",
    expires_at: "2023-01-01T00:00:00Z",
  } as Access;
  expect(status(record, Date.parse(record.expires_at!))).toBe("expired");
  expect(status({ ...record, status: "revoked" }, Date.now())).toBe("revoked");
  expect(status({ ...record, expires_at: null }, Date.now())).toBe(
    "pending_fulfillment",
  );
});

// Only run with a disposable local Supabase stack and an SMTP sink writing the last HTML body.
const inbox = process.env.SW_TEST_INBOX;
test("Local Supabase verification, protected profile, wishlist, logout and password recovery", async ({
  page,
}) => {
  test.skip(
    !inbox || !process.env.SUPABASE_URL?.startsWith("http://127.0.0.1:"),
    "Requires isolated local Supabase and SMTP capture",
  );
  test.setTimeout(70000);
  const email = "test" + Date.now() + "@local.test";
  const password = "aB5" + randomBytes(16).toString("hex");
  const next = "/stories/god-king-emperor?plan=emperor-quarter";
  async function details(pass: string) {
    await page.fill("#email", email);
    await page.fill("#password", pass);
  }
  const submit = () => page.locator(".auth-form .primary:visible").click();
  async function openMail() {
    const html = readFileSync(inbox!, "utf8");
    const url = new URL(
      html.match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&"),
    );
    if (
      url.origin !== process.env.SUPABASE_URL ||
      url.pathname !== "/auth/v1/verify"
    )
      throw Error("Unexpected test inbox link");
    await page.goto(url.href);
  }
  const logout = async () => {
    await page.locator(".account-aside .sign-out").click();
    await expect(page).toHaveURL("/login");
    await page.goto("/account");
    await expect(page).toHaveURL(/login\?next/);
  };
  await page.goto("/register?next=" + encodeURIComponent(next));
  await details(password);
  await page.fill("#confirm", password + "bad");
  await submit();
  await expect(
    page.getByRole("alert").filter({ hasText: "match" }),
  ).toBeVisible();
  await details(password);
  await page.fill("#confirm", password);
  await submit();
  await expect(page).toHaveURL(/verify-email/);
  await openMail();
  await expect(page).toHaveURL(next);
  await expect(page.getByRole("radio").last()).toBeChecked();
  await page.locator(".listen-row .save").click();
  await expect(page.locator(".listen-row .save")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();
  await expect(page.locator(".listen-row .save")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.locator("header").getByText("Account", { exact: true }).click();
  await expect(page.locator(".account-content article")).toHaveCount(1);
  await page.locator("#account-nav").getByText("Settings").click();
  await page.getByLabel("Display name").fill("Test Listener");
  await page.locator(".avatars label").nth(1).click();
  await page.locator(".preferences select").selectOption("Hindi");
  await page.getByLabel("New stories, releases and announcements").check();
  await page.getByText("Save changes").click();
  await expect(
    page.getByText("Your preferences have been saved."),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue("Test Listener");
  await expect(page.locator(".preferences select")).toHaveValue("Hindi");
  await expect(
    page.getByLabel("New stories, releases and announcements"),
  ).toBeChecked();
  await page.locator("#account-nav").getByText("Saved stories").click();
  await page.locator(".account-content .save").click();
  await expect(page.getByText("No saved stories yet")).toBeVisible();
  await page.locator("#account-nav").getByText("My Library").click();
  await expect(page.getByText("Your library is empty")).toBeVisible();
  await page.locator("#account-nav").getByText("Telegram").click();
  await expect(
    page.getByRole("button", { name: "Connect Telegram", exact: true }),
  ).toBeDisabled();
  await logout();
  await page.goto("/forgot-password");
  await page.fill("#email", email);
  await submit();
  await expect(page.locator(".form-success")).toBeVisible();
  await openMail();
  await expect(page).toHaveURL(/reset-password/);
  const changed = password + "X";
  await page.fill("#password", changed);
  await page.fill("#confirm", changed);
  await submit();
  await expect(page).toHaveURL(/login\?updated/);
  await details(password);
  await submit();
  await expect(page.locator(".form-error")).toBeVisible();
  await page.goto("/login?next=" + encodeURIComponent(next));
  await details(changed);
  await submit();
  await expect(page).toHaveURL(next);
  await expect(page.getByRole("radio").last()).toBeChecked();
  await page.goto("/account/settings");
  await logout();
  await page.goto("/admin/login?next=%2Fadmin%2Forders");
  await details(changed);
  await submit();
  await expect(
    page.getByRole("heading", { name: "Staff access required" }),
  ).toBeVisible();
  await expect(page.locator(".workspace")).toHaveCount(0);
  await page.getByRole("button", { name: /switch account/ }).click();
  await expect(page).toHaveURL("/admin/login?next=%2Fadmin%2Forders");
  await expect(
    page.getByRole("button", { name: "Sign in to dashboard" }),
  ).toBeEnabled();
});

test("Local Google sign-in uses PKCE and keeps the return path on cancellation", async ({
  page,
}) => {
  const auth = process.env.SUPABASE_URL;
  test.skip(
    !inbox ||
      auth !== "http://127.0.0.1:27452" ||
      process.env.AUTH_GOOGLE_ENABLED !== "true",
    "Requires disposable Google OAuth fixture",
  );
  const button = page.getByRole("button", { name: "Continue with Google" });
  await page.route("https://accounts.google.com/**", (route) =>
    route.fulfill({ status: 200, body: "Test account selector" }),
  );
  for (const [path, next] of [
    ["/login", "/account"],
    ["/admin/login", "/admin/stories"],
    ["/register", "/account/library"],
  ]) {
    await page.goto(path + "?next=" + encodeURIComponent(next));
    await expect(button).toBeEnabled();
    await page.fill("#email", "incomplete");
    const consent = page.waitForRequest(
      (req) => new URL(req.url()).hostname === "accounts.google.com",
    );
    const start = page.waitForRequest((req) =>
      req.url().startsWith(auth + "/auth/v1/authorize?"),
    );
    const post = page.waitForRequest(
      (req) => req.method() === "POST" && new URL(req.url()).pathname === path,
    );
    await button.click();
    const params = new URL((await start).url()).searchParams;
    expect((await post).postData()).not.toContain("incomplete");
    expect(params.get("provider")).toBe("google");
    expect(params.get("code_challenge_method")?.toLowerCase()).toBe("s256");
    expect(params.get("code_challenge")).toBeTruthy();
    const callback = new URL(params.get("redirect_to")!);
    expect(callback.origin).toBe("http://127.0.0.1:3210");
    expect(callback.pathname).toBe("/auth/callback");
    expect(callback.searchParams.get("next")).toBe(next);
    const provider = new URL((await consent).url()).searchParams;
    expect(provider.get("redirect_uri")).toBe(auth + "/auth/v1/callback");
    expect(provider.get("prompt")).toBe("select_account");
    expect(provider.get("state")).toBeTruthy();
    const verifier = (await page.context().cookies(callback.origin)).find((c) =>
      c.name.endsWith("-code-verifier"),
    );
    expect(verifier?.httpOnly).toBe(true);
    callback.searchParams.set("error", "access_denied");
    await page.goto(callback.href);
    await expect(page).toHaveURL(
      (path === "/admin/login" ? path : "/login") +
        "?error=cancelled&next=" +
        encodeURIComponent(next),
    );
    await expect(
      page.getByRole("status").filter({ hasText: /Sign-in was cancelled/ }),
    ).toBeVisible();
    await expect(page.locator("#password:visible")).toBeEnabled();
  }
  await page.goto("/forgot-password");
  await expect(button).toHaveCount(0);
});
