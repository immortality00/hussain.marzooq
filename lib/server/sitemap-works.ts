import { getDb } from "@/lib/server/db";
import { disciplineWorksFilter } from "@/lib/server/media-serializers";
import { getExhibitionCities } from "@/lib/server/public-media";
import { publicNftFilter } from "@/lib/server/public-nfts";
import { buildFallback } from "@/lib/server/public-read";
import { cityEntries, workEntries, type SitemapWork } from "@/lib/sitemap-works";

const NAMED = { slug: { $type: "string" } };
const FIELDS = { slug: 1, createdAt: 1, updatedAt: 1 };

/**
 * The films, NFTs and exhibition cities whose own pages exist — the same filters their pages and
 * listings use, so a hidden, scheduled, gated, gallery or retired work never appears. A switched-off
 * discipline page lists none of its works (their addresses redirect home).
 */
export async function getSitemapWorks(active: ReadonlySet<string>): Promise<SitemapWork[]> {
  try {
    const db = await getDb();
    const media = db.collection("media");
    const [films, nfts, cities] = await Promise.all([
      active.has("videography")
        ? media.find({ $and: [disciplineWorksFilter("videography"), NAMED] }, { projection: FIELDS }).sort({ createdAt: -1, _id: -1 }).toArray()
        : [],
      active.has("nft")
        ? media.find({ $and: [publicNftFilter(), NAMED] }, { projection: { ...FIELDS, nft: 1 } }).sort({ createdAt: -1, _id: -1 }).toArray()
        : [],
      getExhibitionCities(),
    ]);
    return [...workEntries("videography", films), ...workEntries("nft", nfts), ...cityEntries(cities)];
  } catch (error) {
    return buildFallback(error, []);
  }
}
