// IndexNow (IDX1, 2026-12-20): tells Bing — and through it Copilot and DuckDuckGo, plus Yandex,
// Naver, Seznam, Yep and Amazon, who share every submission — which addresses changed, so they
// recrawl now instead of on their own schedule. Google doesn't take part. The key is public by
// design: it is the file /<key>.txt on the site, which proves the site sent the list.
// Runtime-agnostic.

export const INDEXNOW_KEY = "8f20572630896e0b8fd7b4fc6b7e3d0c";
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const INDEXNOW_MAX_URLS = 10_000;
export const LIVE_ORIGIN = "https://hussain.art";

export const indexNowKeyUrl = (origin = LIVE_ORIGIN) => `${origin}/${INDEXNOW_KEY}.txt`;

/** The page addresses of a sitemap — `<loc>` only, never `<image:loc>`. */
export function sitemapLocs(xml: string): string[] {
  return Array.from(xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g), (match) => match[1].replaceAll("&amp;", "&"));
}

export type IndexNowBody = { host: string; key: string; keyLocation: string; urlList: string[] };

/** One submission: the addresses on the site's own host, once each. Throws past IndexNow's 10,000. */
export function indexNowBody(urls: readonly string[], origin = LIVE_ORIGIN): IndexNowBody {
  const host = new URL(origin).host;
  const urlList = Array.from(
    new Set(
      urls.filter((url) => {
        try {
          const parsed = new URL(url);
          return parsed.protocol === "https:" && parsed.host === host;
        } catch {
          return false;
        }
      })
    )
  );
  if (urlList.length > INDEXNOW_MAX_URLS) {
    throw new Error(`IndexNow takes at most ${INDEXNOW_MAX_URLS} addresses at once; this list has ${urlList.length}.`);
  }
  return { host, key: INDEXNOW_KEY, keyLocation: indexNowKeyUrl(origin), urlList };
}

const ANSWERS: Record<number, string> = {
  200: "received.",
  202: "received; the key is being checked.",
  400: "the request was malformed.",
  403: "the key file wasn't found or doesn't match the key.",
  422: "an address isn't on this host, or the addresses were sent too recently unchanged.",
  429: "too many submissions; wait at least 10 minutes.",
};

export const indexNowAnswer = (status: number) => ANSWERS[status] ?? "unexpected answer.";
