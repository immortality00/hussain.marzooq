import { expect, test } from "@playwright/test";

// ISR1: the work, tag, exhibition, service and blog pages are made on their first visit and then
// served from the cache for 5 minutes; a person's page is rendered on every visit because a
// password-protected profile reads its unlock cookie. Cache headers exist only on a production build
// (`next dev` answers no-store everywhere), so this runs in CI, where Playwright builds the app.
test.skip(!!process.env.PLAYWRIGHT_BASE_URL, "cache headers exist only on the build CI starts");

const CACHED_PAGES = [
  "/photography/exhibitions",
  "/photography/seed-photo-44",
  "/videography/seed-film-3",
  "/nft/seed-edition",
  "/exhibition/paris",
  "/services/seed-editorial-session",
];

for (const path of CACHED_PAGES) {
  test(`${path} is served from the cache after its first visit`, async ({ request }) => {
    const first = await request.get(path, { maxRedirects: 0 });
    expect(first.status()).toBe(200);

    const second = await request.get(path, { maxRedirects: 0 });
    expect(second.status()).toBe(200);
    const cacheControl = second.headers()["cache-control"] ?? "";
    expect(cacheControl).not.toMatch(/no-store|private/);
    expect(cacheControl).toMatch(/s-maxage=300\b/);
    expect(["HIT", "STALE"]).toContain(second.headers()["x-nextjs-cache"]);
  });
}

test("a person's page is rendered on every visit", async ({ request }) => {
  const response = await request.get("/people/seed-person", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"] ?? "").toMatch(/no-store/);
});
