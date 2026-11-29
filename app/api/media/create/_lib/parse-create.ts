import { asBooleanOrNull, asNullableString, asNumberOrNull } from "@/app/api/_lib/common";
import {
  getMediaLists,
  parseMediaLocation,
  parseNftMeta,
  sanitizeAppearances,
  type NftMeta,
} from "@/app/api/_lib/media";
import { parsePublishAt, scheduleOnCreate } from "@/lib/media-schedule";
import {
  getPrimaryMediaFolder,
  normalizeUploadedMediaAsset,
  type NormalizedCloudinaryMediaAsset,
} from "@/lib/server/media-asset-management";
import { parseVideoLink, videoEmbedSrc, type VideoRef } from "@/lib/video-embed";

// A new media item's body, checked. No database reads: the mint's draft stores this result and the
// item is created from it once the chain has confirmed the registration.

export type MediaCreateInput = {
  type: "image" | "video" | "embed";
  title: string;
  description: string;
  mediaLocation: ReturnType<typeof parseMediaLocation>;
  event: string;
  year: number | null;
  tags: string[];
  categories: string[];
  peopleIds: string[];
  requestedPublic: boolean;
  appearances: ReturnType<typeof sanitizeAppearances>;
  asset: NormalizedCloudinaryMediaAsset | null;
  video: VideoRef | null;
  embedUrl: string | null;
  publishAt: Date | null | undefined;
  nft: NftMeta | null;
  order: number;
  blogDraft: boolean;
};

type Parsed = { ok: true; input: MediaCreateInput } | { ok: false; status: number; error: string };

const refuse = (error: string): Parsed => ({ ok: false, status: 400, error });

/** `siteMinted`: the NFT fields come from the chain, never from the body. */
export function parseMediaCreate(body: Record<string, unknown>, options: { siteMinted?: boolean } = {}): Parsed {
  const typeRaw = asNullableString(body.type)?.trim() ?? "";
  const type = typeRaw === "video" || typeRaw === "embed" ? typeRaw : "image";

  const title = (asNullableString(body.title) ?? "").trim().slice(0, 160);
  const yearNum = asNumberOrNull(body.year);
  const { tags, categories, peopleIds } = getMediaLists(body);
  const embedRaw = (asNullableString(body.embedUrl) ?? "").trim();

  if (!title) return refuse("Title required");

  const publishAt = parsePublishAt(body.publishAt);
  if (!publishAt.ok) return refuse(publishAt.error);
  const schedule = scheduleOnCreate(publishAt.value, new Date());
  if (!schedule.ok) return refuse(schedule.error);

  if (categories.length === 0) return refuse("Choose at least one category.");

  const isShowreel = categories.includes("showreel");
  const isVideoPlacement = categories.includes("videography") || isShowreel;
  const allowEmbed = isVideoPlacement && !categories.includes("photography") && !categories.includes("nft");

  if (type === "embed" && !allowEmbed) return refuse("Embed links are allowed only for videography or showreel.");
  if (categories.includes("nft") && type === "embed") return refuse("NFT items must use an uploaded image or video.");

  let asset: NormalizedCloudinaryMediaAsset | null = null;
  const video = type === "embed" ? parseVideoLink(embedRaw) : null;

  if (type === "embed") {
    if (!video) return refuse("Use a valid YouTube or Vimeo video URL.");
  } else {
    const normalized = normalizeUploadedMediaAsset({
      secureUrl: (asNullableString(body.secureUrl) ?? "").trim(),
      publicId: (asNullableString(body.publicId) ?? "").trim(),
      resourceType: (asNullableString(body.resourceType) ?? "").trim(),
      targetFolder: getPrimaryMediaFolder(categories),
    });
    if (!normalized.ok) return refuse(normalized.error);
    asset = normalized.asset;
    if (isShowreel && asset.type !== "video") return refuse("Showreel uploads must be video files.");
  }

  const nftParsed = options.siteMinted ? { ok: true as const, value: null } : parseNftMeta(body, categories.includes("nft"));
  if (!nftParsed.ok) return refuse(nftParsed.error);

  return {
    ok: true,
    input: {
      type,
      title,
      description: (asNullableString(body.description) ?? "").trim().slice(0, 2000),
      mediaLocation: parseMediaLocation(body),
      event: (asNullableString(body.event) ?? "").trim().slice(0, 120),
      year: yearNum !== null && yearNum > 1900 && yearNum < 2100 ? yearNum : null,
      tags,
      categories,
      peopleIds,
      requestedPublic: asBooleanOrNull(body.isPublic) ?? true,
      appearances: sanitizeAppearances(body.appearances),
      asset,
      video,
      embedUrl: video ? videoEmbedSrc(video) : null,
      publishAt: publishAt.value,
      nft: nftParsed.value,
      order: typeof body.order === "number" && Number.isFinite(body.order) ? body.order : 0,
      blogDraft: body.blogDraft !== false,
    },
  };
}
