import type { Db } from "mongodb";
import { asIsoDate, asNullableString, asNumberOrNull, asStringArray, isRecord } from "@/app/api/_lib/common";
import { sanitizeAppearances, type Appearance, type NftMeta } from "@/app/api/_lib/media";
import { mediaPeopleOf, NO_PROFILE_LINKS, type MediaPerson } from "@/lib/linked-people";
import { mediaAssetPath } from "@/lib/media-asset-path";
import { workAddress } from "@/lib/media-address";
import { isPubliclyShown, publicMediaFilter } from "@/lib/media-schedule";
import { publicProfileSlugs } from "@/lib/server/public-profile-links";
import { getAllPageSettings } from "@/lib/server/page-settings";

export type PublicMediaItem = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  location: string | null;
  event: string | null;
  year: number | null;
  tags: string[];
  categories: string[];
  people: MediaPerson[];
  appearances: Appearance[];
  secureUrl: string | null;
  publicId: string | null;
  embedUrl: string | null;
  posterUrl: string | null;
  createdAt: string | null;
  /** The work's own address (DL1), or null: hidden, or its page is switched off. */
  href: string | null;
};

export type AdminMediaListItem = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  secureUrl: string | null;
  embedUrl: string | null;
  posterUrl: string | null;
  categories: string[];
  tags: string[];
  location: string | null;
  peopleIds: string[];
  people: string[];
  event: string | null;
  year: number | null;
  nft: NftMeta | null;
  isPublic: boolean;
  publishAt: string | null;
  createdAt: string | null;
  /** The version the overwrite guard compares (`x-hm-expected-version`). */
  updatedAt: string | null;
};

export function buildPublicMediaQuery({
  type,
  category,
}: {
  type?: "all" | "image" | "video" | "embed" | string | null;
  category?: string | null;
}) {
  const query: Record<string, unknown> = { ...publicMediaFilter() };

  if (type && type !== "all") {
    query.type = type;
  }

  if (category?.trim()) {
    query.categories = category.trim();
  }

  return query;
}

/** The works a discipline's listing shows: Photography's photos, Videography's films (DL1 reads works by the same rule). */
export function disciplineWorksFilter(discipline: "photography" | "videography") {
  return discipline === "photography"
    ? buildPublicMediaQuery({ type: "image", category: "photography" })
    : { $and: [buildPublicMediaQuery({ type: "all", category: "videography" }), { type: { $in: ["video", "embed"] } }] };
}

function getAssetRecord(doc: Record<string, unknown>) {
  return isRecord(doc.asset) ? doc.asset : {};
}

function serializeDate(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (!value) return null;

  const date = new Date(value as string | number | Date);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function getNftMeta(doc: Record<string, unknown>): NftMeta | null {
  const nft = isRecord(doc.nft) ? doc.nft : null;
  if (!nft) return null;

  const currency = asNullableString(nft.currency);
  const editionType = asNullableString(nft.editionType);
  const status = asNullableString(nft.status);

  if (
    !(currency === "ETH" || currency === "SOL" || currency === "XTZ" || currency === "BTC") ||
    !(editionType === "1/1" || editionType === "limited" || editionType === "open") ||
    !(status === "available" || status === "sold" || status === "coming-soon")
  ) {
    return null;
  }

  return {
    price: asNumberOrNull(nft.price),
    currency,
    editionType,
    editionsTotal: asNumberOrNull(nft.editionsTotal),
    editionsRemaining: asNumberOrNull(nft.editionsRemaining),
    openUntil: asNullableString(nft.openUntil),
    status,
    marketplaceUrl: asNullableString(nft.marketplaceUrl),
  };
}

/** `profileSlugs` links each person to their public profile; without it every name stays plain. */
export function toPublicMediaItem(
  doc: Record<string, unknown>,
  profileSlugs: ReadonlyMap<string, string> = NO_PROFILE_LINKS,
  href: string | null = null
): PublicMediaItem {
  const asset = getAssetRecord(doc);

  const secureUrl =
    asNullableString(doc.secureUrl) ??
    asNullableString(asset.secureUrl) ??
    asNullableString((asset as Record<string, unknown>).secure_url);

  const publicId = asNullableString(doc.publicId) ?? asNullableString(asset.publicId);
  const embedUrl = asNullableString(doc.embedUrl) ?? asNullableString(asset.embedUrl);

  return {
    id: String(doc._id),
    type: asNullableString(doc.type) ?? "image",
    title: asNullableString(doc.title) ?? "",
    description: asNullableString(doc.description),
    location: asNullableString(doc.location),
    event: asNullableString(doc.event),
    year: typeof doc.year === "number" ? doc.year : null,
    tags: asStringArray(doc.tags),
    categories: asStringArray(doc.categories),
    people: mediaPeopleOf(doc, profileSlugs),
    appearances: sanitizeAppearances(doc.appearances),
    secureUrl: secureUrl ?? null,
    publicId: publicId ?? null,
    embedUrl: embedUrl ?? null,
    posterUrl: asNullableString(doc.posterUrl),
    createdAt: serializeDate(doc.createdAt),
    href,
  };
}

/** The discipline pages that are on: a work's address is on one of them. */
export async function activeWorkPages(): Promise<Set<string>> {
  return new Set((await getAllPageSettings()).filter((page) => page.isActive).map((page) => page.slug));
}

/** Items for a page a visitor opens: each person linked to their profile when it is public, each work with its address. */
export async function toPublicMediaItems(db: Db, docs: Record<string, unknown>[]): Promise<PublicMediaItem[]> {
  const [profileSlugs, active] = await Promise.all([publicProfileSlugs(db, docs), activeWorkPages()]);
  const now = new Date();
  return docs.map((doc) => toPublicMediaItem(doc, profileSlugs, isPubliclyShown(doc, now) ? workAddress(doc, active) : null));
}

export function toAdminMediaListItem(doc: Record<string, unknown>): AdminMediaListItem {
  const asset = getAssetRecord(doc);
  const storedUrl =
    asNullableString(doc.secureUrl) ??
    asNullableString(asset.secureUrl) ??
    asNullableString((asset as Record<string, unknown>).secure_url);
  const secureUrl =
    doc.deliveryType === "authenticated" ? mediaAssetPath(String(doc._id)) : storedUrl;
  const embedUrl = asNullableString(doc.embedUrl) ?? asNullableString(asset.embedUrl);

  return {
    id: String(doc._id),
    type: asNullableString(doc.type) ?? "image",
    title: asNullableString(doc.title) ?? "",
    description: asNullableString(doc.description),
    secureUrl: secureUrl ?? null,
    embedUrl: embedUrl ?? null,
    posterUrl: asNullableString(doc.posterUrl),
    categories: asStringArray(doc.categories),
    tags: asStringArray(doc.tags),
    location: asNullableString(doc.location),
    peopleIds: asStringArray(doc.peopleIds),
    people: asStringArray(doc.people),
    event: asNullableString(doc.event),
    year: typeof doc.year === "number" ? doc.year : null,
    nft: getNftMeta(doc),
    isPublic: doc.isPublic !== false,
    publishAt: serializeDate(doc.publishAt),
    createdAt: serializeDate(doc.createdAt),
    updatedAt: asIsoDate(doc.updatedAt),
  };
}