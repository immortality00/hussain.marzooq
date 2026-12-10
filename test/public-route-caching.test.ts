import path from "node:path";
import { describe, expect, it } from "vitest";
import { fromRoot, readSource, sourceFiles } from "@/test/support/source-files";

// ISR1: a dynamic public route caches for its `revalidate` time only when it also exports
// `generateStaticParams` (Next 16, "All paths at runtime"); without it every visit is a server
// render. The routes below are rendered on every visit on purpose, because they read a visitor's
// cookie: a password-protected profile, and the galleries.
const RENDERED_EVERY_VISIT = ["g/[slug]", "g/[slug]/[key]", "people/[slug]"];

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
    "$route is cached: generateStaticParams, a 5-minute revalidate, no request data",
    ({ file }) => {
      const source = readSource(file);
      expect(source).toMatch(generatesParams);
      expect(source).toMatch(/export const revalidate = 300;/);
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
