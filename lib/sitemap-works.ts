import { isListedNft, workPath, type WorkDiscipline } from "./media-address";
import { isWorkNameParam } from "./media-slug";
import { toDate } from "./media-schedule";
import { latest } from "./sitemap-dates";

// The work and exhibition pages (DL1) the sitemap lists (IDX1, 2026-12-20): films, NFTs and the
// exhibition cities. Photos stay out for now — they are listed as images on /photography.
// Runtime-agnostic.

export type SitemapWork = { path: string; lastModified?: Date };

type WorkRecord = Record<string, unknown>;

const dated = (...values: unknown[]) => latest(...values.map(toDate));

/**
 * One entry per work that has a name: an unnamed work's address is its id, which forwards once it
 * is named, so it is left out until then. A scheduled work's createdAt is its publish time.
 */
export function workEntries(discipline: WorkDiscipline, docs: readonly WorkRecord[]): SitemapWork[] {
  return docs.flatMap((doc) => {
    if (typeof doc.slug !== "string" || !isWorkNameParam(doc.slug)) return [];
    if (discipline === "nft" && !isListedNft(doc.nft)) return [];
    const lastModified = dated(doc.createdAt, doc.updatedAt);
    return [{ path: workPath(discipline, doc.slug), ...(lastModified ? { lastModified } : {}) }];
  });
}

type CityRecord = { href: string; works: readonly { createdAt?: unknown; updatedAt?: unknown }[] };

/** One entry per exhibition city, dated by the newest of its works. */
export function cityEntries(cities: readonly CityRecord[]): SitemapWork[] {
  return cities.flatMap((city) => {
    if (!/^\/exhibition\/[a-z0-9-]{1,100}$/.test(city.href)) return [];
    const lastModified = dated(...city.works.flatMap((work) => [work.createdAt, work.updatedAt]));
    return [{ path: city.href, ...(lastModified ? { lastModified } : {}) }];
  });
}
