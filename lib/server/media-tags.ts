import { RESERVED_NAMES } from "@/lib/media-slug";

export const TAG_DISCIPLINES = [
  "photography",
  "videography",
  "nft",
  "dancing",
  "web-development",
] as const;

export type TagDiscipline = (typeof TAG_DISCIPLINES)[number];

/** Taken by pages of their own; works can't have these names either (DL1). */
export const RESERVED_TAG_SLUGS = RESERVED_NAMES;

export function slugifyTag(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 60);
}

export function isValidTagSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 60;
}

export function isReservedTagSlug(slug: string): boolean {
  return (RESERVED_TAG_SLUGS as readonly string[]).includes(slug);
}
