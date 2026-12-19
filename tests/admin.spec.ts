import { expect, test } from "@playwright/test";
import { pages, route } from "../src/admin/schema";

test("Guests return to login from every admin section", async ({ page }) => {
  for (const section of pages) {
    const path = route(section);
    await page.goto(path);
    await expect(page).toHaveURL("/login?next=" + encodeURIComponent(path));
    await expect(page.getByRole("table")).toHaveCount(0);
  }
});
