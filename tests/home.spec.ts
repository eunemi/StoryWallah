import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import transcripts from "../src/backend/data/transcripts.json";

for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
  test("Homepage and dialogs at " + width + "px", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: width < 768 ? 700 : 950 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "God King Emperor", level: 1 }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const fits = async () =>
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    for (const title of [
      "God King Emperor",
      "Garud Warrior",
      "Queen of Frost",
      "Beyond Saturn",
    ]) {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect
        .poll(() =>
          page
            .locator(".art img:visible")
            .evaluate((el: HTMLImageElement) => el.naturalWidth),
        )
        .toBeGreaterThan(0);
      await fits();
      await page.getByRole("button", { name: "Next featured story" }).click();
    }
    await page.getByText("Explore Story", { exact: true }).click();
    await expect(page).toHaveURL(/stories\/god-king-emperor$/);
    await expect(page.locator(".story-heading h1")).toHaveText(
      "God King Emperor",
    );
    await fits();
    const summary = page.locator(width <= 900 ? ".mobile-summary" : ".summary");
    await expect(summary).toContainText("₹130");
    await page.getByRole("radio").last().check();
    await expect(summary).toContainText("₹289");
    await expect(summary).toContainText("90 days");
    await summary.getByText("Buy access").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Add to cart");
    await expect(dialog).toContainText("₹289");
    await page.keyboard.press("Escape");
    const mobile = width < 1024;
    if (mobile) await page.getByLabel("Open menu").click();
    await page
      .locator("nav")
      .filter({ visible: true })
      .getByText("Explore Stories")
      .click();
    await expect(page.locator(".story-grid article")).toHaveCount(8);
    await fits();
    if (width <= 960) {
      await page.getByRole("button", { name: "Filters", exact: true }).click();
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      await dialog.getByText("Romance").click();
      await dialog.getByText("Show results").click();
      await expect(page.locator(".story-grid article")).toHaveCount(2);
    }
    if (mobile) await page.getByLabel("Open menu").click();
    await page
      .locator("nav")
      .filter({ visible: true })
      .getByText("Categories")
      .click();
    await expect(page.locator("#genres")).toBeInViewport();
    await page.locator("#genres").getByText("Horror").click();
    await expect(page).toHaveURL(/genre=Horror/);
    await expect(page.locator(".story-grid article")).toHaveCount(2);
    await fits();
    expect(errors).toEqual([]);
  });
}

test("Search, bookmarks, library persistence and navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Search", exact: true }).click();
  const input = page.getByRole("searchbox");
  await expect(input).toBeFocused();
  await input.fill("nothing matches");
  await expect(page.getByText("No stories found")).toBeVisible();
  await input.fill("garud");
  await expect(page.locator(".story-grid article")).toHaveCount(1);
  await page.getByText("Garud Warrior", { exact: true }).click();
  await page
    .locator(".listen-row")
    .getByLabel("Save Garud Warrior to library")
    .click();
  await page.goBack();
  await expect(input).toHaveValue("garud");
  await page.reload();
  await page.locator("header").getByText("My Library").click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText("Garud Warrior", { exact: true }),
  ).toBeVisible();
  await dialog.getByLabel("Save Garud Warrior to library").click();
  await expect(dialog.getByText(/Your library is empty/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("header").getByText("Home").click();
  await page.getByLabel("Next Trending Stories").click();
  await expect(page.getByLabel("Previous Trending Stories")).toBeEnabled();
  await page.getByLabel("View all Trending Stories").click();
  await expect(page.locator(".story-grid article")).toHaveCount(7);
  await page.locator("header").getByText("Sign In").click();
  await expect(page).toHaveURL(/login$/);
  await page.keyboard.press("Escape");
  await page.locator("header").getByText("Offers").click();
  await expect(page.locator("#offers")).toBeInViewport();
  await page
    .getByRole("link", { name: "Refund and Cancellation Policy" })
    .click();
  await expect(page.getByText(/Pending orders can be cancelled/)).toBeVisible();
  await page.goBack();
  await page.getByText("Legends of the Sky").click();
  await dialog.getByText("Garud Warrior", { exact: true }).click();
  await expect(page).toHaveURL(/garud-warrior$/);
});

test("Free previews play, have transcripts and handle errors", async ({
  page,
}) => {
  await page.goto("/");
  const listen = page.getByText("Listen to Preview");
  await listen.click();
  await expect
    .poll(() =>
      page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime),
    )
    .toBeGreaterThan(0);
  await page.getByText("Transcript").click();
  await expect(page.getByText(transcripts.emperor)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("audio")).toHaveCount(0);
  for (const name of Object.keys(transcripts)) {
    const length = await page.evaluate(async (id) => {
      const audio = new Audio("/previews/" + id + ".mp3");
      return new Promise<number>((resolve, reject) => {
        audio.onloadedmetadata = () => resolve(audio.duration);
        audio.onerror = () => reject(new Error("Missing audio for " + id));
      });
    }, name);
    expect(length).toBeGreaterThan(5);
  }
  await page.route("**/*.mp3", (route) => route.abort());
  await page.reload();
  await listen.click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Retry" }),
  ).toBeVisible();
  await page.unroute("**/*.mp3");
  await page.getByText("Retry").click();
  await expect
    .poll(() =>
      page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime),
    )
    .toBeGreaterThan(0);
});

test("Automated accessibility scan of the homepage, story and discovery", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "God King Emperor", level: 1 }),
  ).toBeVisible();
  const audit = async () => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map((v) => ({ id: v.id, example: v.nodes[0].failureSummary })),
    ).toEqual([]);
  };
  await audit();
  await page.getByText("Explore Story", { exact: true }).click();
  await expect(page.locator(".story-heading")).toBeVisible();
  await audit();
  await page.goto("/stories");
  await expect(page.locator(".story-grid article").first()).toBeVisible();
  await audit();
  await page.setViewportSize({ width: 320, height: 680 });
  await audit();
});
