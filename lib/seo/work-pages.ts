import type { Metadata } from "next";
import cloudinaryImageLoader from "@/lib/cloudinary-image-loader";
import { mediaMetaLine } from "@/components/media/utils";
import { workPageTitle, type WorkDiscipline } from "@/lib/media-address";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";
import { breadcrumbNode, compact, personRef, type JsonLdNode } from "@/lib/seo/structured-data";
import { videoObjectNode } from "@/lib/seo/structured-data-content";

// What a work's own page (DL1) tells a share preview and a search engine.

/** Sizes already on Cloudinary's strict list: next/image's 1200 for the share card, the image sitemap's 1920. */
const SHARE_WIDTH = 1200;
const IMAGE_WIDTH = 1920;

const LISTING_NAMES: Record<WorkDiscipline, string> = { photography: "Photography", videography: "Videography", nft: "NFT" };

export type WorkFacts = {
  discipline: WorkDiscipline;
  path: string;
  title: string;
  description: string | null;
  year: number | null;
  location: string | null;
  event: string | null;
  /** The picture: a photo, an artwork, or a film's thumbnail. */
  image: string | null;
  /** A film: its uploaded file or its player. */
  film: { file: string | null; embed: string | null } | null;
  createdAt: string | null;
};

const sized = (src: string | null, width: number) => (src ? cloudinaryImageLoader({ src, width }) : null);

/** A picture at the share card's size. */
export function shareImageOf(src: string | null): string | undefined {
  return sized(src, SHARE_WIDTH) ?? undefined;
}

export function workDescription(work: WorkFacts, pageDescription: string): string {
  return work.description?.trim() || mediaMetaLine(work) || pageDescription;
}

export function workMetadata(work: WorkFacts, pageDescription: string): Metadata {
  return buildPublicMetadata({
    title: workPageTitle(work.title),
    description: workDescription(work, pageDescription),
    path: work.path,
    image: shareImageOf(work.image),
  });
}

/** Breadcrumbs, and the work itself: a film as a video (its page is its watch page), a picture credited to `creator`. */
export function workJsonLd(work: WorkFacts, creator: string): (JsonLdNode | null)[] {
  const name = work.title.trim() || "Untitled";
  const crumbs = breadcrumbNode([
    { name: LISTING_NAMES[work.discipline], path: `/${work.discipline}` },
    { name, path: work.path },
  ]);
  if (work.film) {
    return [
      crumbs,
      videoObjectNode({
        name,
        description: work.description,
        posterUrl: work.image,
        contentUrl: work.film.file,
        embedUrl: work.film.embed,
        uploadDate: work.createdAt,
      }),
    ];
  }
  const contentUrl = sized(work.image, IMAGE_WIDTH);
  const picture = contentUrl
    ? compact({
        "@type": "ImageObject",
        name,
        description: work.description,
        contentUrl,
        uploadDate: work.createdAt,
        creator: personRef(creator),
        creditText: creator,
        copyrightNotice: `© ${creator}`,
      })
    : null;
  return [crumbs, picture];
}
