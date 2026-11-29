import { parseVideoLink } from "@/lib/video-embed";
import { throwIfMediaInUse } from "@/lib/client/media-usage-api";
import type { MediaUsageChoice } from "@/lib/media-in-use";
import { adminWrite } from "@/lib/client/admin-store";
import { expectVersion, throwIfRecordChanged } from "@/lib/record-changed";
import type { MediaItem } from "./types";
import type { SavedMedia } from "./media-store";
import { publishAtPayload, publishScheduleError, type PublishSchedule } from "@/lib/media-schedule";

type SaveNotes = { posterMissing?: boolean; deliveryError?: unknown; draftError?: unknown };

export function deliveryErrorOf(data: SaveNotes | null) {
  return typeof data?.deliveryError === "string" ? data.deliveryError : null;
}

/** Why a new item's blog draft (U7) was not made; the item itself saved. */
export function draftErrorOf(data: SaveNotes | null) {
  return typeof data?.draftError === "string" ? data.draftError : null;
}

function savedFrom(data: Partial<SavedMedia> | null): SavedMedia | null {
  return data?.item && data.listItem ? { item: data.item, listItem: data.listItem } : null;
}

export async function fetchMediaItem(id: string): Promise<MediaItem> {
  const res = await fetch(`/api/media/${encodeURIComponent(id)}`, { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    item?: MediaItem;
    error?: string;
  };

  if (!res.ok || !data?.ok || !data.item) {
    throw new Error(data?.error ?? "Failed to load media.");
  }

  return data.item;
}

export type MediaFieldsArgs = {
  title: string;
  description: string;
  location: string;
  locationId: string | null;
  locationLat: number | null;
  locationLon: number | null;
  locationCountryCode: string | null;
  event: string;
  year: string;
  tags: string[];
  categories: string[];
  peopleIds: string[];
  isPublic: boolean;
  schedule: PublishSchedule;
  appearances: unknown[];
};

/** The item's own fields, checked: what every save sends, and what a mint sends with its site copy. */
export function mediaFieldsPayload(args: MediaFieldsArgs): Record<string, unknown> {
  if (args.categories.length === 0) {
    throw new Error("Choose a category first.");
  }

  if (args.peopleIds.length > 60) {
    throw new Error("A media item can link to a maximum of 60 people profiles.");
  }

  const scheduleError = args.isPublic ? publishScheduleError(args.schedule) : null;
  if (scheduleError) throw new Error(scheduleError);

  const yearNum = args.year.trim() ? Number(args.year.trim()) : null;
  const yearValue = yearNum !== null && Number.isFinite(yearNum) ? yearNum : null;

  return {
    title: args.title.trim(),
    description: args.description.trim() || null,
    location: args.location.trim() || null,
    locationId: args.locationId,
    locationLat: args.locationLat,
    locationLon: args.locationLon,
    locationCountryCode: args.locationCountryCode,
    event: args.event.trim() || null,
    year: yearValue,
    tags: args.tags,
    categories: args.categories,
    peopleIds: args.peopleIds,
    isPublic: args.isPublic,
    ...(args.isPublic ? { publishAt: publishAtPayload(args.schedule) } : {}),
    appearances: args.appearances,
  };
}

export function buildMediaPayload(
  args: MediaFieldsArgs & {
    editingId: string;
    mode: "upload" | "embed";
    embedUrl: string;
    uploaded: { secureUrl: string; publicId: string; resourceType: string } | null;
    nftPrice: string;
    nftCurrency: string;
    nftEditionType: string;
    nftEditionsTotal: string;
    nftEditionsRemaining: string;
    nftOpenUntil: string;
    nftStatus: string;
    nftMarketplaceUrl: string;
  }
) {
  const isNft = args.categories.includes("nft");
  const isShowreel = args.categories.includes("showreel");

  if (isNft && args.mode === "embed") {
    throw new Error("NFT items must use an uploaded image or video.");
  }

  if (isShowreel && args.mode === "upload" && args.uploaded?.resourceType !== "video") {
    throw new Error("Showreel uploads must be video files.");
  }

  const payloadBase: Record<string, unknown> = {
    ...mediaFieldsPayload(args),
    nft: isNft
      ? {
          price: args.nftPrice.trim() === "" ? null : Number(args.nftPrice),
          currency: args.nftCurrency,
          editionType: args.nftEditionType,
          editionsTotal:
            args.nftEditionsTotal.trim() === "" ? null : Number(args.nftEditionsTotal),
          editionsRemaining:
            args.nftEditionsRemaining.trim() === ""
              ? null
              : Number(args.nftEditionsRemaining),
          openUntil: args.nftOpenUntil.trim() || null,
          status: args.nftStatus,
          marketplaceUrl: args.nftMarketplaceUrl.trim() || null,
        }
      : null,
  };

  let payloadWithAsset: Record<string, unknown> | null = null;

  if (args.mode === "embed") {
    if (!parseVideoLink(args.embedUrl)) {
      throw new Error("Paste a YouTube or Vimeo video link.");
    }

    payloadWithAsset = { ...payloadBase, type: "embed", embedUrl: args.embedUrl.trim() };
  } else {
    if (args.uploaded) {
      payloadWithAsset = {
        ...payloadBase,
        type: args.uploaded.resourceType === "video" ? "video" : "image",
        secureUrl: args.uploaded.secureUrl,
        publicId: args.uploaded.publicId,
        resourceType: args.uploaded.resourceType,
      };
    } else if (!args.editingId) {
      throw new Error("Upload a file first.");
    }
  }

  return { payloadBase, payloadWithAsset };
}

const CREATE_TOUCHES = ["media", "dashboard", "mediaTags", "blog"] as const;
export const CHANGE_TOUCHES = ["media", "dashboard", "mediaTags", "pages", "blog"] as const;

export async function saveMediaItem(args: {
  editingId: string;
  payloadBase: Record<string, unknown>;
  payloadWithAsset: Record<string, unknown> | null;
  usages?: MediaUsageChoice;
  expected?: string | null;
}) {
  if (!args.editingId) {
    const res = await adminWrite(
      "/api/media/create",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args.payloadWithAsset) },
      CREATE_TOUCHES
    );

    const data = (await res.json().catch(() => null)) as
      | (Partial<SavedMedia> & SaveNotes & { ok?: boolean; id?: string; error?: string })
      | null;

    if (!res.ok || !data?.ok) {
      throw new Error(data?.error ?? "Save failed.");
    }

    return {
      mode: "created" as const,
      id: data.id ?? null,
      posterMissing: data.posterMissing === true,
      deliveryError: deliveryErrorOf(data),
      draftError: draftErrorOf(data),
      saved: savedFrom(data),
    };
  }

  const updateBody = { ...(args.payloadWithAsset ?? args.payloadBase), usages: args.usages };

  const res = await adminWrite(
    `/api/media/${encodeURIComponent(args.editingId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...expectVersion(args.expected) },
      body: JSON.stringify(updateBody),
    },
    CHANGE_TOUCHES
  );

  const data = (await res.json().catch(() => null)) as
    | (Partial<SavedMedia> & SaveNotes & { ok?: boolean; error?: string; pagesNotUpdated?: string[] })
    | null;

  if (!res.ok || !data?.ok) {
    throwIfMediaInUse(data);
    throwIfRecordChanged(data);
    throw new Error(data?.error ?? "Update failed.");
  }

  return {
    mode: "updated" as const,
    id: args.editingId,
    posterMissing: data.posterMissing === true,
    deliveryError: deliveryErrorOf(data),
    pagesNotUpdated: Array.isArray(data.pagesNotUpdated) ? data.pagesNotUpdated : [],
    saved: savedFrom(data),
  };
}

export async function deleteMediaItem(id: string, removeFromPages = false) {
  const query = removeFromPages ? "?detach=1" : "";
  const res = await adminWrite(`/api/media/${encodeURIComponent(id)}${query}`, { method: "DELETE" }, CHANGE_TOUCHES);

  const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string };

  if (!res.ok || !data?.ok) {
    throwIfMediaInUse(data);
    throw new Error(data?.error ?? "Delete failed.");
  }
}