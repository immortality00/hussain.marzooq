import { expect, test } from "@playwright/test";

// A browser without 3D graphics: an iPhone in Lockdown Mode, some company computers, search engines' own browsers. The
// homepage and Photography were replaced by the error page there until 2026-12-30: three throws when it can't start.
test.use({ launchOptions: { args: ["--disable-3d-apis"] } });

test("the homepage keeps its heading, its photos and the exhibition cities", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => document.createElement("canvas").getContext("webgl2"))).toBeNull();
  const cities = page.locator("#exhibitions");
  await cities.scrollIntoViewIfNeeded();
  await cities.getByRole("button", { name: /Paris/ }).click();
  await expect(page.getByRole("dialog", { name: /Paris/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Something went wrong");
});

test("Photography shows its Grid, with no Cylinder to choose", async ({ page }) => {
  await page.goto("/photography");
  await expect(page.getByRole("button", { name: /^Seed Photo \d+/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Cylinder" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Photography/);
});
