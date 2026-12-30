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

// The weather address of "The Dancer of Your Sky" (netlify/edge-functions/sky.ts): a question to be answered, not a page.
const SKY = "/sky/";

// An interactive artwork's bare page (play.hussain.art): its own page on the site is the one to find.
const PLAY = "/play/";

// Crawlers that collect pages to train AI models (Hussain, IDX1 2026-12-20 — his collector
// licence already forbids AI training). Each vendor's search and answer crawlers are separate names and
// stay under `*`, like Googlebot and Bingbot. Google-Extended stays open: it also serves Google's answers.
const AI_TRAINING_CRAWLERS = ["GPTBot", "ClaudeBot", "Applebot-Extended", "CCBot", "Meta-ExternalAgent"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin/", "/g/", "/api/", SKY, PLAY, ...FILTERED_PAGES, ...PREFETCH_DATA],
      },
      { userAgent: AI_TRAINING_CRAWLERS, disallow: "/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
