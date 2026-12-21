import { test, expect } from "@playwright/test";
import { validate, embed } from "../src/shared/media/types";

test("Upload formats, limits and external video allowlist", () => {
  for (const [name, type] of Object.entries({
    "cover.JPG": "image/jpeg",
    "poster.avif": "image/avif",
    "poster.png": "image/png",
    "cover.webp": "image/webp",
  }))
    expect(validate(name, type, 123, "poster").mime).toBe(type);
  expect(() => validate("bad.svg", "image/svg+xml", 100, "poster")).toThrow();
  expect(() => validate("fake.jpg", "video/mp4", 100, "poster")).toThrow();
  expect(() =>
    validate("big.wav", "audio/wav", 51 * 1048576, "audio"),
  ).toThrow();
  expect(() => validate("paid.mp3", "audio/mpeg", 100, "avatar")).toThrow();
  expect(embed("https://youtu.be/abcdefghijk")).toBe(
    "https://www.youtube-nocookie.com/embed/abcdefghijk",
  );
  expect(embed("https://vimeo.com/12345678")).toBe(
    "https://player.vimeo.com/video/12345678",
  );
  expect(embed("https://vimeo.com.example.org/12345678")).toBeNull();
});

test("Private originals and arbitrary paths are unavailable to visitors", async ({
  request,
}) => {
  const path = "/art/uploads/00000000-0000-0000-0000-000000000000.png";
  for (const url of [
    "/api/media?path=" + encodeURIComponent(path),
    "/api/media?path=https://example.org",
    path,
  ]) {
    expect((await request.get(url)).status()).toBe(404);
  }
});
test("Preview continues across navigation and closes cleanly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/stories/god-king-emperor");
  await page.getByRole("button", { name: "Next preview" }).click();
  await expect(page.locator("audio")).toHaveAttribute(
    "src",
    "/previews/emperor-oath.mp3",
  );
  await page.getByRole("button", { name: "Previous preview" }).click();
  await page.getByRole("button", { name: "Play preview", exact: true }).click();
  await expect(page.getByLabel("Pause preview")).toBeVisible();
  await page.locator(".collection .card-actions a").first().click();
  const mini = page.getByRole("complementary", { name: "Preview player" });
  await expect(mini).toBeVisible();
  await expect(mini.getByLabel("Pause preview")).toBeVisible();
  await mini.getByLabel("Close player").click();
  await expect(mini).toHaveCount(0);
  await expect(page.locator("audio")).toHaveCount(1);
});

test("Local Storage rejects a spoof and accepts multiple signed image uploads", async ({
  page,
}) => {
  const state = process.env.SW_MEDIA_STATE;
  test.skip(
    !state ||
      !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(
        process.env.SUPABASE_URL || "",
      ),
    "Needs disposable local Supabase and staff browser state",
  );
  const { readFileSync } = await import("node:fs");
  await page
    .context()
    .addCookies(JSON.parse(readFileSync(state!, "utf8")).cookies);
  await page.goto("/admin/media");
  await page.getByRole("button", { name: "Upload media", exact: true }).click();
  const d = page.getByRole("dialog");
  const input = d.locator("input[type=file]");
  await input.setInputFiles({
    name: "spoof.png",
    mimeType: "image/png",
    buffer: Buffer.from("not a png"),
  });
  await d.locator(".consent input").check();
  await d.getByText("Upload 1 file").click();
  await expect(d.getByRole("alert")).toContainText("Verification failed");
  await d.getByText("Remove", { exact: true }).click();
  await input.setInputFiles(["public/art/frost.webp", "public/art/garud.webp"]);
  await d.getByLabel("Crop").first().selectOption({ label: "Category · 1:1" });
  await d.locator(".consent input").check();
  await d.getByText("Upload 2 files").click();
  await expect(d.getByText("Uploaded · 100%")).toHaveCount(2, {
    timeout: 20000,
  });
});
