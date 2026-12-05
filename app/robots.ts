import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/site-url";

// Pre-filled contact links and filter views: every person, NFT and service page links to
// its own /contact?…, so crawling them spends Google's small budget on copies of one page
// (canonical /contact). The pages themselves stay crawlable — a rule matches by prefix.
const FILTERED_PAGES = ["/contact?", "/services?", "/blog?"];

// Next's prefetch data for the next page (`?_rsc=…`): when Google renders a page, every
// visible link fetches it, and each fetch uses the site's crawl allowance — 35% of Google's
// requests on 2026-12-05 (IDX1). No page needs it to render; its own data is in its HTML.
const PREFETCH_DATA = ["/*?_rsc=", "/*&_rsc="];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin/", "/g/", "/api/", ...FILTERED_PAGES, ...PREFETCH_DATA],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
