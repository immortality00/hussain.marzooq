import { cache } from "react";
import { unstable_cache } from "next/cache";
import { exhibitionNames, exhibitionPath } from "@/lib/exhibition-address";
import { getDb } from "@/lib/server/db";
import cloudinaryImageLoader from "@/lib/cloudinary-image-loader";
import { TRANSITION_IMAGE_WIDTH } from "@/lib/image-sizes";
import { TRANSITION_IMAGES_TAG, TRANSITION_POOL_SIZE } from "@/lib/transition-images";
import { PUBLIC_MEDIA_PAGE_SIZE } from "@/lib/media-cursor";
import {
  buildPublicMediaQuery,
  disciplineWorksFilter,
  toPublicMediaItem,
  toPublicMediaItems,
  type PublicMediaItem,
} from "@/lib/server/media-serializers";
import { buildFallback } from "@/lib/server/public-read";

const PUBLIC_MEDIA_FIELDS = {
  type: 1,
  title: 1,
  description: 1,
  location: 1,
  event: 1,
  year: 1,
  tags: 1,
  categories: 1,
  people: 1,
  peopleIds: 1,
  appearances: 1,
  secureUrl: 1,
  publicId: 1,
  embedUrl: 1,
  posterUrl: 1,
  asset: 1,
  createdAt: 1,
  slug: 1,
  nft: 1,
} as const;

/** The first page of a discipline's listing, newest first. */
async function listDisciplineWorks(discipline: "photography" | "videography") {
  const db = await getDb();

  const docs = await db
    .collection("media")
    .find(disciplineWorksFilter(discipline))
    .sort({ createdAt: -1, _id: -1 })
    .limit(PUBLIC_MEDIA_PAGE_SIZE)
    .toArray();

  return toPublicMediaItems(db, docs as Record<string, unknown>[]);
}

// A single, consistent gallery pool for the page transition — a random pick of
// all the library's public photos, sized down for the grid. One pick serves
// every visit until it is five minutes old or a media change drops it, so the
// transition reads the same everywhere and its photos stay in the browser's
// cache; the grid shuffles them again on every click. The browser loads it from
// /api/transition-images after the page: in the page's own layout, this cache's
// five minutes would also set every page's (Next.js keeps a page for the
// shortest time of the caches it reads), and pages are cached for a day.
const getCachedTransitionImages = unstable_cache(
  async (): Promise<string[]> => {
    const db = await getDb();
    const docs = await db
      .collection("media")
      .aggregate([
        { $match: buildPublicMediaQuery({ type: "image" }) },
        { $sample: { size: TRANSITION_POOL_SIZE } },
        { $project: PUBLIC_MEDIA_FIELDS },
      ])
      .toArray();
    return docs
      .map((doc) => toPublicMediaItem(doc as Record<string, unknown>).secureUrl)
      .filter((url): url is string => Boolean(url))
      .map((url) => cloudinaryImageLoader({ src: url, width: TRANSITION_IMAGE_WIDTH }));
  },
  ["transition-images"],
  { revalidate: 300, tags: [TRANSITION_IMAGES_TAG] },
);

/**
 * The current pick, for /api/transition-images. At request time a database failure throws, so the cached list
 * stays the last good one (a list of none would play no transition for five minutes); during the build, with no
 * database in CI, it is empty.
 */
export async function readTransitionImages(): Promise<string[]> {
  try {
    return await getCachedTransitionImages();
  } catch (error) {
    return buildFallback(error, []);
  }
}

export async function getPhotographyItems(): Promise<PublicMediaItem[]> {
  try {
    return await listDisciplineWorks("photography");
  } catch (error) {
    return buildFallback(error, []);
  }
}

export async function getVideographyItems(): Promise<PublicMediaItem[]> {
  try {
    return await listDisciplineWorks("videography");
  } catch (error) {
    return buildFallback(error, []);
  }
}

async function getMediaByTagImpl({
  category,
  mediaMode,
  tagSlug,
  limit = PUBLIC_MEDIA_PAGE_SIZE,
}: {
  category: string;
  mediaMode: "image" | "video";
  tagSlug: string;
  limit?: number;
}): Promise<PublicMediaItem[]> {
  const db = await getDb();

  const docs = await db
    .collection("media")
    .find({
      $and: [
        buildPublicMediaQuery({
          type: mediaMode === "image" ? "image" : "all",
          category,
        }),
        { tags: tagSlug },
        ...(mediaMode === "video" ? [{ type: { $in: ["video", "embed"] } }] : []),
      ],
    })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .toArray();

  return toPublicMediaItems(db, docs as Record<string, unknown>[]);
}

export async function getMediaByTag(args: {
  category: string;
  mediaMode: "image" | "video";
  tagSlug: string;
  limit?: number;
}): Promise<PublicMediaItem[]> {
  try {
    return await getMediaByTagImpl(args);
  } catch (error) {
    return buildFallback(error, []);
  }
}

export type ExhibitionCity = {
  locationId: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  works: PublicMediaItem[];
  /** Its window's own address (DL1): /exhibition/<city>. */
  href: string;
};

async function getExhibitionCitiesImpl(): Promise<ExhibitionCity[]> {
  const db = await getDb();

  const docs = await db
    .collection("media")
    .find({
      $and: [
        buildPublicMediaQuery({ type: "all" }),
        { appearances: { $elemMatch: { kind: "exhibited" } } },
      ],
    })
    .project(PUBLIC_MEDIA_FIELDS)
    .sort({ createdAt: -1, _id: -1 })
    .limit(500)
    .toArray();

  const byLocation = new Map<string, ExhibitionCity>();

  for (const item of await toPublicMediaItems(db, docs as Record<string, unknown>[])) {
    for (const appearance of item.appearances) {
      if (
        appearance.kind !== "exhibited" ||
        !appearance.locationId ||
        appearance.lat === null ||
        appearance.lon === null
      ) {
        continue;
      }

      const existing = byLocation.get(appearance.locationId);
      if (existing) {
        existing.works.push(item);
      } else {
        byLocation.set(appearance.locationId, {
          locationId: appearance.locationId,
          city: appearance.city,
          country: appearance.country,
          lat: appearance.lat,
          lon: appearance.lon,
          works: [item],
          href: "",
        });
      }
    }
  }

  const cities = Array.from(byLocation.values());
  const names = exhibitionNames(cities);
  return cities
    .map((city) => ({ ...city, href: exhibitionPath(names.get(city.locationId) ?? city.locationId) }))
    .sort((a, b) => b.works.length - a.works.length);
}

/** One read per request: the homepage and an exhibition's own address share it. */
export const getExhibitionCities = cache(async (): Promise<ExhibitionCity[]> => {
  try {
    return await getExhibitionCitiesImpl();
  } catch (error) {
    return buildFallback(error, []);
  }
});

/** The exhibition city whose window an address opens (DL1). */
export async function getExhibitionCity(href: string): Promise<ExhibitionCity | null> {
  return (await getExhibitionCities()).find((city) => city.href === href) ?? null;
}

export async function getShowreelItem(): Promise<PublicMediaItem | null> {
  try {
    const db = await getDb();

    const doc = await db
      .collection("media")
      .find({
        $and: [
          buildPublicMediaQuery({ type: "all", category: "showreel" }),
          { type: { $in: ["video", "embed"] } },
        ],
      })
      .sort({ createdAt: -1, _id: -1 })
      .limit(1)
      .next();

    return doc ? toPublicMediaItem(doc as Record<string, unknown>) : null;
  } catch (error) {
    return buildFallback(error, null);
  }
}