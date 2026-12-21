import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { command } from "../src/shared/cart/model";
async function add(page: Page, slug: string) {
  await page.goto("/stories/" + slug);
  await page.getByRole("button", { name: "Buy access" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page).toHaveURL(/\/cart$/);
}
async function fits(page: Page) {
  for (const width of [320, 375, 768, 1024, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 850 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
  }
}
test("Cart rejects submitted money and unapproved checkout", () => {
  expect(
    command.safeParse({
      op: "add",
      entry: { id: "emperor-month", kind: "plan", price: 0 },
    }).success,
  ).toBe(false);
  expect(
    command.safeParse({
      op: "place",
      accepted: false,
      review: "d".repeat(32),
      revision: "11111111-1111-4111-8111-111111111111",
    }).success,
  ).toBe(false);
});
test("Guest cart persists, changes plan and clears across viewports", async ({
  page,
}) => {
  await add(page, "god-king-emperor");
  await expect(page.locator(".cart-final")).toContainText("₹130");
  await page
    .getByLabel("Access plan for God King Emperor")
    .selectOption("emperor-quarter");
  await expect(page.locator(".cart-final")).toContainText("₹289");
  await add(page, "garud-warrior");
  await page.reload();
  await expect(page.locator(".cart-line")).toHaveCount(2);
  await fits(page);
  await page.getByRole("button", { name: "Remove God King Emperor" }).click();
  await expect(page.locator(".cart-line")).toHaveCount(1);
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Clear cart" }).click();
  await expect(page.getByText("Your cart is empty")).toBeVisible();
});
test("Bundle expands to the purchased stories", async ({ page }) => {
  await page.goto("/");
  await page.locator(".offers button").first().click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.locator(".cart-line")).toHaveCount(2);
  await expect(page.locator(".cart-final")).toContainText("₹169");
});
test("Checkout requires an authenticated session", async ({ page }) => {
  await page.goto("/checkout");
  await expect(page).toHaveURL("/login?next=%2Fcheckout");
});
test("Local guest merge, pending order, cancellation and zero-price fulfillment", async ({
  page,
}) => {
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  const state = process.env.SW_CART_STATE;
  test.skip(
    !state ||
      !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(
        process.env.SUPABASE_URL || "",
      ),
    "Disposable fixture with TEST7 and FREE7 coupons",
  );
  await add(page, "god-king-emperor");
  await page
    .context()
    .addCookies(JSON.parse(readFileSync(state!, "utf8")).cookies);
  // Wait for the merge action to release the guest cookie before editing the quote.
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) => c.name === "sw-cart"),
    )
    .toBe(true);
  await page.goto("/checkout");
  await expect
    .poll(
      async () =>
        (await page.context().cookies()).some((c) => c.name === "sw-cart"),
      { timeout: 12000 },
    )
    .toBe(false);
  await expect(page.locator(".cart-final")).toContainText("₹130");
  await fits(page);
  await page.getByRole("textbox", { name: "Coupon code" }).fill("TEST7");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".cart-final")).toContainText("₹117");
  await page.reload();
  await expect(page.locator(".cart-final")).toContainText("₹117");
  const terms = page.getByRole("checkbox", {
    name: /I accept the purchase conditions/,
  });
  const place = page.getByRole("button", { name: "Create pending order" });
  await expect(place).toBeDisabled();
  await terms.check();
  await expect(place).toBeEnabled();
  await place.click();
  await expect(
    page.getByRole("heading", { name: "Pending payment" }),
  ).toBeVisible();
  await page.goto(page.url() + "?paid=1");
  await expect(
    page.getByRole("heading", { name: "Pending payment" }),
  ).toBeVisible();
  await fits(page);
  page.on("dialog", (d) => d.accept());
  await page.getByText("Cancel order").click();
  await expect(page.getByText("Payment cancelled")).toBeVisible();
  await add(page, "garud-warrior");
  await page.getByText("Proceed to checkout").click();
  await expect(page).toHaveURL("/checkout");
  await terms.check();
  await expect(place).toBeEnabled();
  await page.getByRole("textbox", { name: "Coupon code" }).fill("FREE7");
  // Hold the real coupon request so even a fast server exercises pending consent.
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/checkout", async (route) => {
    if (route.request().method() === "POST") await pending;
    await route.continue();
  });
  try {
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(terms).toBeDisabled();
    await expect(page.locator(".cart-cta button")).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.locator(".cart-final")).toContainText("₹0");
  const confirm = page.getByRole("button", { name: "Confirm free order" });
  await expect(terms).toBeEnabled();
  await expect(terms).not.toBeChecked();
  await expect(confirm).toBeDisabled();
  await terms.check();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByText("Access activation pending")).toBeVisible();
});
