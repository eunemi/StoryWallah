import { expect, test } from "@playwright/test";
import { pages, route } from "../src/shared/admin/schema";

test("Guests return to login from every admin section", async ({ page }) => {
  for (const section of pages) {
    const path = route(section);
    await page.goto(path);
    await expect(page).toHaveURL(
      "/admin/login?next=" + encodeURIComponent(path),
    );
    await expect(page.getByRole("table")).toHaveCount(0);
  }
});

test("Staff sign-in keeps only approved admin destinations", async ({
  page,
}) => {
  await page.goto("/login?next=%2Fadmin%2Fstories");
  await expect(page).toHaveURL("/admin/login?next=%2Fadmin%2Fstories");
  await expect(
    page.getByRole("heading", { name: "Admin portal" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Create account" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("link", { name: "Back to sign in" }),
  ).toHaveAttribute("href", "/admin/login?next=%2Fadmin%2Fstories");
  for (const invalid of [
    "/account",
    "//example.org",
    "/admin/login",
    "/admin/unknown",
  ]) {
    await page.goto("/admin/login?next=" + encodeURIComponent(invalid));
    await expect(
      page.getByRole("link", { name: "Forgot password?" }),
    ).toHaveAttribute("href", "/forgot-password?next=%2Fadmin");
  }
  await page.goto("/auth/callback?next=%2Fadmin%2Forders");
  await expect(page).toHaveURL(
    "/admin/login?error=callback&next=%2Fadmin%2Forders",
  );
  await expect(
    page.getByRole("status").filter({ hasText: /invalid or has expired/ }),
  ).toBeVisible();
});
