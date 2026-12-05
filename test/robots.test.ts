import { describe, expect, test } from "vitest";
import robots from "@/app/robots";
import { SITE_URL } from "@/lib/seo/site-url";

const result = robots();
const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
const disallow = [rule.disallow ?? []].flat();

// Google matches a rule against the start of path + query, where `*` is any run of
// characters and a final `$` ends the match; the longest matching rule wins over
// `Allow: /` — so a URL is blocked when any Disallow rule matches it.
const ruleMatches = (pattern: string, url: string) => {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`).test(url);
};
const blocked = (url: string) => disallow.some((pattern) => ruleMatches(pattern, url));

describe("robots.txt", () => {
  test("keeps every public page crawlable", () => {
    for (const path of [
      "/",
      "/contact",
      "/services",
      "/services/portrait-session",
      "/blog",
      "/blog/a-post",
      "/photography",
      "/photography/fashion",
      "/people/someone",
    ]) {
      expect(blocked(path), path).toBe(false);
    }
  });

  test("blocks the pre-filled contact links and filter views", () => {
    for (const url of [
      "/contact?category=photography",
      "/contact?service=Portrait%20Inquiry&category=photography&context=Inquiry%20source",
      "/services?category=photography",
      "/blog?category=notes",
    ]) {
      expect(blocked(url), url).toBe(true);
    }
  });

  test("blocks Next's prefetch data and nothing else", () => {
    for (const url of [
      "/videography?_rsc=8beP30HoHeTT_i8p",
      "/?_rsc=OAKJjdvKIHmfMyjQ",
      "/people/moe-nablsi?_rsc=u8M6s7F5L0pc3jUo",
      "/photography/fine-art?_rsc=w69dgqk71StAJM18",
      "/nft?view=all&_rsc=abc",
    ]) {
      expect(blocked(url), url).toBe(true);
    }
    for (const path of ["/videography", "/videography/dancing", "/nft", "/people/rsc-fan"]) {
      expect(blocked(path), path).toBe(false);
    }
  });

  test("still blocks admin, galleries and the API", () => {
    expect(blocked("/admin/dashboard")).toBe(true);
    expect(blocked("/g/a-gallery")).toBe(true);
    expect(blocked("/api/media/list-public")).toBe(true);
  });

  test("points at the sitemap on the site's own origin", () => {
    expect(result.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    expect(result.host).toBe(SITE_URL);
  });
});
