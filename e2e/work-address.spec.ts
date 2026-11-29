import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E } from "./fixtures";

// Every work has its own address (DL1): a popup shows it, Back closes it, and the address opens the
// work over its own page.

const popup = (page: Page, name: string) => page.getByRole("dialog", { name });
const card = (scope: Page | Locator, title: string) => scope.getByRole("button", { name: new RegExp(`^${title}\\b`) });
const historyLength = (page: Page) => page.evaluate(() => window.history.length);

test.describe("Photography", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("hm.photography.view", "grid"));
  });

  test("a photo shows its address; moving on changes it in the same step; Back closes it, the page where it was", async ({
    page,
  }) => {
    await page.goto("/photography");
    await card(page, "Seed Photo 7").scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    const steps = await historyLength(page);

    await card(page, "Seed Photo 7").click();
    await expect(popup(page, "Seed Photo 7")).toBeVisible();
    await expect(page).toHaveURL(/\/photography\/seed-photo-7$/);
    await expect(page).toHaveTitle("Seed Photo 7 — Hussain.Art");

    await page.keyboard.press("ArrowRight");
    await expect(popup(page, "Seed Photo 8")).toBeVisible();
    await expect(page).toHaveURL(/\/photography\/seed-photo-8$/);
    expect(await historyLength(page)).toBe(steps + 1);

    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/photography$/);
    await expect(page).toHaveTitle("Photography — Hussain.Art");
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThan(2);

    await page.goForward();
    await expect(popup(page, "Seed Photo 8")).toBeVisible();
  });

  test("Close returns to the page's address", async ({ page }) => {
    await page.goto("/photography");
    await card(page, "Seed Photo 3").click();
    await popup(page, "Seed Photo 3").getByRole("button", { name: "Close" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/photography$/);
  });

  test("a shared link or a reload opens the photo over Photography, previous / next included", async ({ page }) => {
    await page.goto("/photography/seed-photo-50");
    const shown = popup(page, "Seed Photo 50");
    await expect(shown).toBeVisible();
    await expect(page).toHaveTitle("Seed Photo 50 — Hussain.Art");
    // Past the first page of 30: the list loads on until it holds the photo.
    await expect(shown.getByRole("button", { name: "Previous" })).not.toHaveAttribute("aria-disabled", "true");

    await page.keyboard.press("ArrowLeft");
    await expect(page).toHaveURL(/\/photography\/seed-photo-49$/);
    await page.reload();
    await expect(popup(page, "Seed Photo 49")).toBeVisible();

    await popup(page, "Seed Photo 49").getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/photography$/);
    await expect(page).toHaveTitle("Photography — Hussain.Art");
  });

  test("Copy link copies the photo's own address", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium lets a test read the clipboard");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/photography");
    await card(page, "Seed Photo 5").click();
    const link = popup(page, "Seed Photo 5").getByRole("button", { name: "Copy link" });

    await link.click();
    await expect(popup(page, "Seed Photo 5").getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/photography\/seed-photo-5$/);
  });

  test("a renamed photo's old address forwards to its new one", async ({ page }) => {
    await page.goto(`/photography/${E2E.renamedPhotoName}`);
    await expect(page).toHaveURL(/\/photography\/seed-photo-2$/);
    await expect(popup(page, "Seed Photo 2")).toBeVisible();
  });

  test("a tag page keeps its address, and a photo opened there returns to it", async ({ page }) => {
    await page.goto("/photography/exhibitions");
    await card(page, "Seed Photo 4").click();
    await expect(page).toHaveURL(/\/photography\/seed-photo-4$/);

    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/photography\/exhibitions$/);
  });
});

test("a hidden, unknown or misplaced work has no page", async ({ request }) => {
  for (const path of [
    "/photography/seed-private-frame",
    "/photography/no-such-work",
    "/videography/seed-photo-1",
    "/nft/seed-photo-1",
    "/photography/Seed-Photo-1",
  ]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
});

test("a film opens at its own address, from Videography or a link", async ({ page }) => {
  await page.goto("/videography");
  // A film's card is named by its play badge first.
  await card(page, "Play Seed Film 2").click();
  await expect(page).toHaveURL(/\/videography\/seed-film-2$/);

  await page.goto("/videography/seed-film-3");
  await expect(popup(page, "Seed Film 3")).toBeVisible();
});

test("an NFT opens at its own address, from the NFT page or a link", async ({ page }) => {
  await page.goto("/nft");
  await page.getByRole("button", { name: "View Seed Collectible" }).click();
  await expect(page).toHaveURL(/\/nft\/seed-collectible$/);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto("/nft/seed-edition");
  await expect(popup(page, "Seed Edition")).toBeVisible();
});

test("on a person's page the address shows the work, their own name stays plain, Back returns", async ({ page }) => {
  await page.goto("/people/seed-person");
  await card(page, "Seed Photo 1").click();
  const shown = popup(page, "Seed Photo 1");
  await expect(page).toHaveURL(/\/photography\/seed-photo-1$/);
  await expect(shown.getByText(E2E.personName, { exact: true })).toBeVisible();
  await expect(shown.getByRole("link", { name: E2E.personName })).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/people\/seed-person$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test.describe("the globe", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".preloader-root")).toHaveCount(0, { timeout: 20_000 });
  });

  test("a city's window and a work in it each show their address; Escape closes one at a time, never replaying the intro", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /^Paris/ }).click();
    const city = popup(page, "Exhibited works in Paris, France");
    await expect(city).toBeVisible();
    await expect(page).toHaveURL(/\/exhibition\/paris$/);
    await expect(page).toHaveTitle("Exhibitions in Paris, France — Hussain.Art");

    await card(city, "Seed Photo 1").click();
    await expect(page).toHaveURL(/\/photography\/seed-photo-1$/);

    await page.keyboard.press("Escape");
    await expect(popup(page, "Seed Photo 1")).toHaveCount(0);
    await expect(city).toBeVisible();
    await expect(page).toHaveURL(/\/exhibition\/paris$/);

    await page.keyboard.press("Escape");
    await expect(city).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await page.waitForTimeout(1000);
    await expect(page.locator(".preloader-root")).toHaveCount(0);
  });

  test("Back from a page opened in a work opens the city and the work again, with no intro", async ({ page }) => {
    await page.getByRole("button", { name: /^Paris/ }).click();
    const city = popup(page, "Exhibited works in Paris, France");
    await card(city, "Seed Photo 1").click();
    await popup(page, "Seed Photo 1").getByRole("link", { name: E2E.personName }).click();
    await expect(page).toHaveURL(/\/people\/seed-person$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/photography\/seed-photo-1$/);
    await expect(popup(page, "Seed Photo 1")).toBeVisible();
    await expect(city).toBeVisible();
    await expect(page.locator(".preloader-root")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/exhibition\/paris$/);
    await expect(city).toBeVisible();
    await page.goBack();
    await expect(city).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });
});

test("an exhibition's own address opens the homepage with its city's window, without the intro", async ({ page, request }) => {
  await page.goto("/exhibition/paris");
  const city = popup(page, "Exhibited works in Paris, France");
  await expect(city).toBeVisible();
  await expect(page).toHaveTitle("Exhibitions in Paris, France — Hussain.Art");
  await expect(page.locator(".preloader-root")).toHaveCount(0);

  await city.getByRole("button", { name: "Close" }).click();
  await expect(city).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".preloader-root")).toHaveCount(0);

  expect((await request.get("/exhibition/nowhere", { maxRedirects: 0 })).status()).toBe(404);
  const bare = await request.get("/exhibition", { maxRedirects: 0 });
  expect(bare.status()).toBe(307);
  expect(bare.headers().location).toMatch(/\/#exhibitions$/);
});
