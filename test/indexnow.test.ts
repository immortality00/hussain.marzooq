import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { INDEXNOW_KEY, INDEXNOW_MAX_URLS, indexNowAnswer, indexNowBody, sitemapLocs } from "@/lib/indexnow";

describe("IndexNow", () => {
  // IndexNow: 8–128 characters of a–z, A–Z, 0–9 and "-", in a file named after it, holding it exactly.
  test("serves its key from /<key>.txt, holding the key and nothing else", () => {
    expect(INDEXNOW_KEY).toMatch(/^[a-zA-Z0-9-]{8,128}$/);
    expect(readFileSync(`public/${INDEXNOW_KEY}.txt`, "utf8")).toBe(INDEXNOW_KEY);
  });

  test("reads page addresses from a sitemap, never its image addresses", () => {
    const xml = `<urlset><url><loc>https://hussain.art/</loc></url><url><loc>https://hussain.art/photography</loc>
      <image:image><image:loc>https://res.cloudinary.com/demo/image/upload/a.jpg</image:loc></image:image></url></urlset>`;
    expect(sitemapLocs(xml)).toEqual(["https://hussain.art/", "https://hussain.art/photography"]);
  });

  test("sends only the site's own https addresses, once each, with the key's location", () => {
    expect(
      indexNowBody([
        "https://hussain.art/",
        "https://hussain.art/",
        "https://hussain-marzooq.com/about",
        "http://hussain.art/about",
        "not an address",
        "https://hussain.art/videography/salsa-show",
      ])
    ).toEqual({
      host: "hussain.art",
      key: INDEXNOW_KEY,
      keyLocation: `https://hussain.art/${INDEXNOW_KEY}.txt`,
      urlList: ["https://hussain.art/", "https://hussain.art/videography/salsa-show"],
    });
  });

  test("refuses more addresses than one submission takes", () => {
    const urls = Array.from({ length: INDEXNOW_MAX_URLS + 1 }, (_, i) => `https://hussain.art/p/${i}`);
    expect(() => indexNowBody(urls)).toThrow(/at most 10000/);
  });

  test("words every answer", () => {
    expect(indexNowAnswer(200)).toBe("received.");
    expect(indexNowAnswer(403)).toMatch(/key file/);
    expect(indexNowAnswer(500)).toBe("unexpected answer.");
  });
});
