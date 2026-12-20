import { expect, test } from "@playwright/test";

// Every public page is served from the cache for a day (a save refreshes it at once): the listings,
// and the work, tag, exhibition, service, blog and person pages, made on their first visit (ISR1).
// Only an unlocked profile's own page reads a cookie, and is rendered on every visit. A 5-minute cache
// anywhere in a page shortens the page's to 5 minutes, so the listings are checked too. Cache headers
// exist only on a production build (`next dev` answers no-store everywhere), so this runs in CI, where
// Playwright builds the app.
test.skip(!!process.env.PLAYWRIGHT_BASE_URL, "cache headers exist only on the build CI starts");

const CACHED_PAGES = [
  "/",
  "/photography",
  "/about",
  "/people/seed-person",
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
    expect(cacheControl).toMatch(/s-maxage=86400\b/);
    expect(["HIT", "STALE"]).toContain(second.headers()["x-nextjs-cache"]);
  });
}

test("an unlocked profile's page needs its cookie, and is never cached", async ({ request }) => {
  const response = await request.get("/people/seed-person/unlocked", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers()["location"] ?? "").toMatch(/\/people\/seed-person$/);
  expect(response.headers()["cache-control"] ?? "").not.toMatch(/s-maxage/);
});

test("the transition photos are served from the cache for 5 minutes", async ({ request }) => {
  await request.get("/api/transition-images");
  const second = await request.get("/api/transition-images");
  expect(second.status()).toBe(200);
  expect(second.headers()["cache-control"] ?? "").toMatch(/s-maxage=300\b/);
  expect(Array.isArray((await second.json()).images)).toBe(true);
});
