import path from "node:path";
import { describe, expect, it } from "vitest";
import { fromRoot, readSource, sourceFiles } from "@/test/support/source-files";

// ISR1: a dynamic public route caches for its `revalidate` time only when it also exports
// `generateStaticParams` (Next 16, "All paths at runtime"); without it every visit is a server
// render. The routes below are rendered on every visit on purpose, because they read a visitor's
// cookie: a password-protected profile once unlocked, and the galleries. A person's public page
// is cached: it shows a password-protected profile's lock and never reads the cookie.
const RENDERED_EVERY_VISIT = ["g/[slug]", "g/[slug]/[key]", "people/[slug]/unlocked"];

// Every public page is cached for a day and refreshed by the saves that change it, and by the
// watch when something scheduled goes live; a 5-minute timer sent a rebuild to the database on
// the first visit after every 5 minutes, page by page.
const ONE_DAY = /export const revalidate = 86400;/;

const site = fromRoot("app", "(site)");
const dynamicPages = sourceFiles(site, /^page\.tsx$/)
  .map((file) => ({ file, route: path.relative(site, path.dirname(file)).split(path.sep).join("/") }))
  .filter(({ route }) => route.includes("["));

const generatesParams = /export (async )?function generateStaticParams\(/;
const forceDynamic = /export const dynamic = "force-dynamic";/;

describe("public dynamic routes", () => {
  it("lists every route rendered on every visit that still exists", () => {
    const routes = dynamicPages.map((page) => page.route);
    expect(routes).toEqual(expect.arrayContaining(RENDERED_EVERY_VISIT));
  });

  it.each(dynamicPages.filter((page) => !RENDERED_EVERY_VISIT.includes(page.route)))(
    "$route is cached: generateStaticParams, a one-day revalidate, no request data",
    ({ file }) => {
      const source = readSource(file);
      expect(source).toMatch(generatesParams);
      expect(source).toMatch(ONE_DAY);
      expect(source).not.toMatch(forceDynamic);
      expect(source).not.toMatch(/from "next\/headers"/);
    }
  );

  it.each(dynamicPages.filter((page) => RENDERED_EVERY_VISIT.includes(page.route)))(
    "$route says it is rendered on every visit",
    ({ file }) => {
      const source = readSource(file);
      expect(source).toMatch(forceDynamic);
      expect(source).not.toMatch(generatesParams);
    }
  );
});

describe("an interactive artwork", () => {
  it.each([
    ["alone on the screen", ["(play)", "nft", "[slug]", "play", "page.tsx"]],
    ["its bare page", ["play", "[cid]", "route.ts"]],
  ])("%s: cached for a day, no request data", (_name, file) => {
    const source = readSource(fromRoot("app", ...file));
    expect(source).toMatch(generatesParams);
    expect(source).toMatch(ONE_DAY);
    expect(source).not.toMatch(/from "next\/headers"/);
  });
});

describe("public pages", () => {
  // Every page but those rendered per visit and the two that only redirect (no data to cache).
  const redirectOnly = (source: string) => /^\s*redirect\(/m.test(source) && !source.includes("@/lib/server/");
  const pages = sourceFiles(site, /^page\.tsx$/).filter((file) => {
    const source = readSource(file);
    return !/export const dynamic = "force-dynamic";/.test(source) && !redirectOnly(source);
  });

  it.each(pages.map((file) => ({ file, route: path.relative(site, path.dirname(file)) || "/" })))(
    "$route is cached for a day",
    ({ file }) => {
      expect(readSource(file)).toMatch(ONE_DAY);
    }
  );

  // Next.js keeps a page for the shortest time of the caches it reads: a 5-minute cache in the
  // layout held every page to 5 minutes. The two background jobs belong to route handlers only.
  it("no page or layout reads a timed cache or starts a background job", () => {
    const rendered = [
      ...sourceFiles(site, /\.tsx?$/),
      ...sourceFiles(fromRoot("components"), /\.tsx?$/),
      fromRoot("app", "layout.tsx"),
      fromRoot("app", "global-not-found.tsx"),
    ];
    const offenders = rendered.filter((file) =>
      /unstable_cache|getCachedTransitionImages|readTransitionImages|scheduleNftChainSync|scheduleMissingPosterRetry|next: \{ revalidate/.test(readSource(file))
    );
    expect(offenders.map((file) => path.relative(fromRoot(), file))).toEqual([]);
  });
});
