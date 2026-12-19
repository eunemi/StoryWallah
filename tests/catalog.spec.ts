import { test, expect } from "@playwright/test";

test("Catalog filtering, URL restoration, and sorting", async ({ page }) => {
  await page.goto("/stories");
  const grid = page.locator(".story-grid:visible article");
  const search = page.getByRole("searchbox");
  const first = grid.first().locator("strong");
  await expect(first).toHaveText("The Tiger Queen");
  await search.fill("Hindi fantasy");
  await expect(grid).toHaveCount(2);
  await search.fill("Hindi");
  await expect(grid).toHaveCount(7);
  await search.clear();
  await page.locator(".filters-panel:visible").getByText("Fantasy").click();
  await expect(grid).toHaveCount(3);
  await page
    .getByRole("combobox", { name: "Language", exact: true })
    .selectOption("Hindi");
  await page.locator(".filters-panel:visible").getByText("Ongoing").click();
  await page.getByRole("spinbutton", { name: "Minimum price" }).fill("120");
  await page.getByRole("spinbutton", { name: "Maximum price" }).fill("130");
  await expect(page).toHaveURL(/max=130/);
  await expect(first).toHaveText("God King Emperor");
  await expect(grid).toHaveCount(1);
  await page.reload();
  await expect(
    page.getByRole("spinbutton", { name: "Minimum price" }),
  ).toHaveValue("120");
  await expect(
    page.getByRole("spinbutton", { name: "Maximum price" }),
  ).toHaveValue("130");
  await expect(
    page.getByRole("combobox", { name: "Language", exact: true }),
  ).toHaveValue("Hindi");
  await expect(
    page.locator(".filters-panel:visible").getByText("Ongoing"),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("spinbutton", { name: "Maximum price" }).fill("119");
  await expect(page.getByText("No stories found")).toBeVisible();
  await page
    .getByText("Clear all", { exact: true })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/stories$/);
  await page.locator(".filters-panel:visible").getByText("Completed").click();
  await expect(grid).toHaveCount(8);
  await expect(page.locator(".result-bar")).toContainText("8 stories");
  await page.locator(".filters-panel:visible").getByText("Clear all").click();
  const sort = page.getByRole("combobox", { name: "Sort by" });
  await sort.selectOption("low");
  await expect(first).toHaveText("Beyond Saturn");
  await sort.selectOption("high");
  await expect(first).toHaveText("God King Emperor");
  await sort.selectOption("recent");
  await expect(first).toHaveText("Bombay After Dark");
  await page.getByRole("link", { name: "Next page" }).click();
  await expect(grid).toHaveCount(5);
  await expect(page).toHaveURL(/sort=recent.*page=2/);
  await page.getByLabel("Previous page").click();
  await expect(first).toHaveText("Bombay After Dark");
  await page.goto("/stories?min=-5&page=999&status=unrecognized");
  await expect(
    page.getByRole("navigation", { name: "Catalog pages" }),
  ).toContainText("Page 2 of 2");
});

test("All published story routes, recommendations, metadata and unknown slug", async ({
  page,
}) => {
  await page.goto("/stories");
  const cards = page.locator(".story-grid:visible .card-link");
  await expect(cards).toHaveCount(8);
  const gather = () =>
    cards.evaluateAll((nodes) =>
      nodes.map((n) => ({
        href: n.getAttribute("href")!,
        title: n.querySelector("strong")!.textContent!,
      })),
    );
  const stories = await gather();
  await page.getByRole("link", { name: "Next page" }).click();
  await expect(cards).toHaveCount(5);
  stories.push(...(await gather()));
  expect(new Set(stories.map((s) => s.href)).size).toBe(13);
  for (const { href, title } of stories) {
    const response = await page.goto(href);
    expect(response?.status()).toBe(200);
    await expect(page.locator(".story-heading h1")).toHaveText(title);
    await expect(page).toHaveTitle(new RegExp(title));
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /webp$/,
    );
    await expect(page.locator(".poster img")).toHaveAttribute("alt", /.+/);
    await expect(page.locator(".plan-list label")).toHaveCount(2);
    await expect(page.locator(".collection article").first()).toBeVisible();
    await expect(
      page.locator('.collection a[href="' + href + '"]'),
    ).toHaveCount(0);
    await expect
      .poll(() =>
        page.locator("audio").evaluate((a: HTMLAudioElement) => a.duration),
      )
      .toBeGreaterThan(5);
  }
  const missing = await page.goto("/stories/not-published");
  expect(missing?.status()).toBe(404);
  await expect(page.getByText("Page not found")).toBeVisible();
});

test("Preview transport, speed, volume, multiple tracks, and card navigation", async ({
  page,
}) => {
  await page.goto("/stories");
  await page.getByRole("button", { name: "Preview God King Emperor" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect
    .poll(() =>
      page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime),
    )
    .toBeGreaterThan(0);
  await dialog.getByText("View Story").click();
  const player = page.locator(".deck");
  await player.getByLabel("Play preview", { exact: true }).click();
  await player.getByLabel("Pause preview").click();
  const seek = page.getByLabel("Seek preview");
  await seek.press("End");
  await seek.press("ArrowLeft");
  await expect
    .poll(() =>
      page.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime),
    )
    .toBeGreaterThan(5);
  await page.getByLabel("Playback speed").selectOption("1.5");
  await page.getByLabel("Volume", { exact: true }).press("ArrowLeft");
  const audio = page.locator("audio");
  await expect(audio).toHaveJSProperty("playbackRate", 1.5);
  await expect(audio).toHaveJSProperty("volume", 0.99);
  await page.getByLabel("Mute", { exact: true }).click();
  await expect(audio).toHaveJSProperty("muted", true);
  await page.getByLabel("Unmute").click();
  await page.getByLabel("Preview track").selectOption("1");
  await expect(audio).toHaveAttribute("src", "/previews/emperor-oath.mp3");
  await player.getByText("Transcript").click();
  await expect(page.getByText(/Inside the hall/)).toBeVisible();
  await player.getByLabel("Replay from start").click();
  await expect
    .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
    .toBeGreaterThan(0);
  await page.getByText("How will I receive my episodes?").click();
  await expect(
    page.getByText(/Private channels require verified ownership/),
  ).toBeVisible();
  await page.locator(".collection .card-actions a").first().click();
  await expect(page).toHaveURL(/queen-of-frost$/);
});
