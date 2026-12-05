import { expect, test } from "@playwright/test";
import { E2E } from "./fixtures";
import { otherDevice, signIn } from "./admin-helpers";

const DAY = 86_400;

function cachedUntilChanged(cacheControl: string | undefined) {
  const value = cacheControl ?? "";
  if (value.includes("no-store") || value.includes("private")) return false;
  const shared = /s-maxage=(\d+)/.exec(value);
  return !shared || Number(shared[1]) >= DAY;
}

async function renameService(page: import("@playwright/test").Page, id: string | null, name: string) {
  return page.evaluate(
    async ({ id, name }) => {
      const list = await (await fetch("/api/admin/snapshot")).json();
      const service = (id ? list.data.services.find((s: { id: string }) => s.id === id) : list.data.services[0]) as {
        id: string;
      };
      const res = await fetch(`/api/services/${service.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      return { ok: res.ok, id: service.id };
    },
    { id, name }
  );
}

// Other specs (the contact form's) expect the seeded service's own name, so a rename here is always put back.
let renamedServiceId: string | null = null;

test.afterEach(async ({ browser }) => {
  if (!renamedServiceId) return;
  const other = await otherDevice(browser);
  expect((await renameService(other.page, renamedServiceId, E2E.serviceName)).ok).toBe(true);
  renamedServiceId = null;
  await other.context.close();
});

test.describe("admin speed", () => {
  test("serves the sign-in page and every admin screen pre-built, with no five-minute expiry", async ({ page }) => {
    const signInPage = await page.request.get("/admin/sign-in");
    expect(signInPage.status()).toBe(200);
    expect(cachedUntilChanged(signInPage.headers()["cache-control"])).toBe(true);
    expect(signInPage.headers()["x-robots-tag"]).toContain("noindex");
    expect(await signInPage.text()).not.toContain("available worldwide");

    await signIn(page);
    for (const path of ["/admin/dashboard", "/admin/inquiries", "/admin/media/list", "/admin/blog/edit"]) {
      const screen = await page.request.get(path);
      expect(screen.status(), path).toBe(200);
      expect(cachedUntilChanged(screen.headers()["cache-control"]), path).toBe(true);
      expect(await screen.text(), path).not.toContain("available worldwide");
    }

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
  });

  test("a screen never visited before shows its data without waiting for the server", async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();

    await page.route(/\/api\//, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      await route.continue();
    });

    await page.locator("aside").getByRole("link", { name: "Media", exact: true }).click();
    await expect(page.getByText(/Seed Photo \d+/).first()).toBeVisible({ timeout: 2_000 });
  });

  test("a change made on another device shows when the screen is opened", async ({ page, browser }) => {
    await signIn(page);
    await page.locator("aside").getByRole("link", { name: "Services", exact: true }).click();
    await expect(page.getByText(E2E.serviceName).first()).toBeVisible();

    const other = await otherDevice(browser);
    const renamed = await renameService(other.page, null, "Renamed On Another Device");
    renamedServiceId = renamed.id;
    await other.context.close();
    expect(renamed.ok).toBe(true);

    await page.locator("aside").getByRole("link", { name: /^Dashboard/ }).click();
    await page.locator("aside").getByRole("link", { name: "Services", exact: true }).click();
    await expect(page.getByText("Renamed On Another Device").first()).toBeVisible({ timeout: 10_000 });
  });
});
