import { describe, expect, test } from "vitest";
import robots from "@/app/robots";
import { SITE_URL } from "@/lib/seo/site-url";

const result = robots();
const rules = [result.rules].flat();
const rule = rules[0];
const disallow = [rule.disallow ?? []].flat();
const agentsOf = (group: (typeof rules)[number]) => [group.userAgent ?? []].flat();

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
    expect(blocked("/sky/now.svg?z=Asia%2FDubai&o=240&n=1")).toBe(true);
  });

  test("points at the sitemap on the site's own origin", () => {
    expect(result.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });

  // Google ignores `Host:` and flagged it in Search Console (IDX1, 2026-12-20).
  test("writes no Host line", () => {
    expect(result.host).toBeUndefined();
  });

  test("keeps AI training crawlers out of the whole site", () => {
    const training = rules.filter((group) => agentsOf(group).includes("GPTBot"));
    expect(training).toHaveLength(1);
    expect(agentsOf(training[0])).toEqual(["GPTBot", "ClaudeBot", "Applebot-Extended", "CCBot", "Meta-ExternalAgent"]);
    expect([training[0].disallow].flat()).toEqual(["/"]);
    expect(training[0].allow).toBeUndefined();
  });

  // A crawler named in a group of its own ignores `*`, so search and answer crawlers must
  // never get one — they read the site under `*`, like Google.
  test("leaves search and answer crawlers under the general rules", () => {
    const named = rules.flatMap(agentsOf).filter((agent) => agent !== "*");
    for (const agent of [
      "Googlebot",
      "Google-Extended",
      "Bingbot",
      "Applebot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "Claude-SearchBot",
      "Claude-User",
      "PerplexityBot",
      "Perplexity-User",
    ]) {
      expect(named, agent).not.toContain(agent);
    }
    expect(agentsOf(rule)).toEqual(["*"]);
  });
});
