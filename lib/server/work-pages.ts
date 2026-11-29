import { toEmbedUrl } from "@/lib/video-embed";
import { cloudinaryVideoFrameUrl } from "@/lib/seo/structured-data-content";
import type { WorkFacts } from "@/lib/seo/work-pages";
import { publishedProfile } from "@/lib/seo/search-profile";
import { getSearchProfile } from "@/lib/server/page-sections";
import type { PublicMediaItem } from "@/lib/server/media-serializers";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// A work's own page (DL1) in the shape its metadata and structured data read.

const frameOf = (file: string | null) => (file ? cloudinaryVideoFrameUrl(file) : null);

export function mediaWorkFacts(item: PublicMediaItem, discipline: "photography" | "videography"): WorkFacts {
  const isFilm = item.type === "video" || item.type === "embed";
  const file = item.type === "video" ? item.secureUrl : null;
  const embed = item.type === "embed" && item.embedUrl ? (toEmbedUrl(item.embedUrl) ?? item.embedUrl) : null;
  return {
    discipline,
    path: item.href ?? `/${discipline}/${item.id}`,
    title: item.title,
    description: item.description,
    year: item.year,
    location: item.location,
    event: item.event,
    image: isFilm ? (item.posterUrl ?? frameOf(file)) : item.secureUrl,
    film: isFilm ? { file, embed } : null,
    createdAt: item.createdAt,
  };
}

export function nftWorkFacts(item: PublicNftItem): WorkFacts {
  const isFilm = item.mediaType === "video";
  return {
    discipline: "nft",
    path: item.href,
    title: item.title,
    description: item.description,
    year: item.year,
    location: item.location,
    event: item.event,
    image: isFilm ? frameOf(item.mediaUrl) : item.mediaUrl,
    film: isFilm ? { file: item.mediaUrl, embed: null } : null,
    createdAt: null,
  };
}

/** Who a work's picture is credited to: the Search profile's name. */
export async function workCreator(): Promise<string> {
  return publishedProfile(await getSearchProfile()).name;
}
