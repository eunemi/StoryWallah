import { expect, test } from "@playwright/test";
import { pages, route } from "../src/shared/admin/schema";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
const sizes = [
  [320, 640],
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [820, 1180],
  [1024, 768],
  [1280, 800],
  [1440, 960],
  [1920, 1080],
  [2560, 1440],
  [844, 390],
  [932, 430],
  [1180, 820],
];
const local = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(
  process.env.SUPABASE_URL || "",
);
const paths = {
  public: [
    "/",
    "/stories",
    "/stories/god-king-emperor",
    "/cart",
    "/login",
    "/admin/login",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
    "/offers",
    "/policies/terms",
    "/policies/privacy",
    "/policies/refunds",
    "/policies/access",
    "/policies/renewals",
    "/policies/ownership",
    "/policies/telegram",
    "/policies/contact",
    "/missing-page",
  ],
  customer: [
    "/account",
    ...[
      "library",
      "orders",
      "notifications",
      "support",
      "saved",
      "settings",
      "telegram",
    ].map((n) => "/account/" + n),
    "/checkout",
  ],
  owner: pages.map(route),
};
for (const role of ["public", "customer", "owner"] as const) {
  test("Responsive layouts · " + role, async ({ page }) => {
    const state =
      role === "owner" ? process.env.SW_MEDIA_STATE : process.env.SW_CART_STATE;
    test.skip(
      role !== "public" && (!state || !local),
      "Requires local seeded accounts",
    );
    if (role !== "public")
      await page
        .context()
        .addCookies(JSON.parse(readFileSync(state!, "utf8")).cookies);
    test.setTimeout(210000);
    const issues: string[] = [];
    page.on("pageerror", () =>
      issues.push("page error on " + new URL(page.url()).pathname),
    );
    for (const path of paths[role]) {
      const r = await page.goto(path, { waitUntil: "domcontentloaded" });
      if (
        (!r?.ok() && path !== "/missing-page") ||
        (new URL(page.url()).pathname !== path && path !== "/offers")
      )
        issues.push("Unexpected navigation " + path);
      await expect(page.locator("h1:visible").first()).toBeVisible();
      if (role === "owner")
        await expect(page.locator(".workspace:visible").first()).toBeVisible();
      if (role === "customer" && path !== "/checkout")
        await expect(
          page.locator(".account-content:visible").first(),
        ).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const overflow = await page.evaluate(async () => {
          await new Promise(requestAnimationFrame);
          return document.documentElement.scrollWidth - window.innerWidth;
        });
        if (overflow > 1) issues.push(path + " " + width + "px +" + overflow);
      }
      if (process.env.SW_AUDIT_AXE === "1") {
        await page.setViewportSize({ width: 1280, height: 860 });
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        for (const issue of violations)
          if (["serious", "critical"].includes(issue.impact || ""))
            issues.push(path + " " + issue.id);
        if (violations.length)
          console.log(
            "AXE",
            path,
            violations
              .map(
                (x) =>
                  x.id +
                  ":" +
                  x.nodes.length +
                  " " +
                  String(x.nodes[0]?.target).slice(0, 64),
              )
              .join(", "),
          );
      }
    }
    expect(issues).toEqual([]);
  });
}
