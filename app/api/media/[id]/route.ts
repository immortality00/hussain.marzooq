import { revalidateMediaSurfaces, revalidateSitePages } from "@/app/api/_lib/revalidate";
import { savedAdminMedia, serializeAdminMediaItem } from "@/lib/server/admin-media";
import { mediaInUseResponse, usageUpdateFailedResponse } from "@/app/api/_lib/media-usage";
import { getDb } from "@/lib/server/db";
import { findByIdOr404, requireAdminObjectId } from "@/app/api/_lib/admin-route";
import { noStoreJson } from "@/app/api/_lib/common";
import { duplicateVideoMessage, findMediaWithVideo } from "@/app/api/_lib/media";
import { deleteStoredMediaAsset, getStoredMediaAsset } from "@/lib/server/media-asset-management";
import {
  findPrivateGalleriesUsingMedia,
  formatPrivateGalleryMediaDeleteBlocker,
} from "@/lib/server/private-gallery-admin";
import { changedSinceOpened, recordChangedResponse } from "@/app/api/_lib/record-version";
import { findMediaUsageConflicts, removeMediaUsages } from "@/lib/server/media-usage";
import { parseMediaPatch } from "./_lib/parse-media-patch";
import { guardMintedDelete, guardMintedPatch } from "./_lib/minted-guard";
import { buildMediaSet, type MediaSet } from "./_lib/media-set";
import { checkPageUsage, finishFileChange } from "./_lib/media-page-usage";
import { applyAssetChange } from "./_lib/media-asset-change";
import { deletePosterUnlessShown, writeMediaChange } from "./_lib/media-write";
import { retireWaitingDrafts } from "@/lib/server/waiting-drafts";
import { scheduleOnUpdate } from "@/lib/media-schedule";
import { deliveryFailureText, syncMediaDelivery } from "@/lib/server/media-delivery";
import { syncWorkName } from "@/lib/server/media-names";
import { queueImageWarm } from "@/lib/server/cloudinary-warm";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminObjectId(ctx);
  if (gate instanceof Response) return gate;
  const { oid } = gate;

  const db = await getDb();
  const found = await findByIdOr404(db, "media", oid);
  if (found instanceof Response) return found;
  const { doc } = found;

  const item = await serializeAdminMediaItem(db, doc);

  return noStoreJson({ ok: true, item });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminObjectId(ctx);
  if (gate instanceof Response) return gate;
  const { oid } = gate;

  const parsed = parseMediaPatch(await req.json().catch(() => null));
  if (!parsed.ok) return parsed.response;

  const db = await getDb();
  const existingFound = await findByIdOr404(db, "media", oid);
  if (existingFound instanceof Response) return existingFound;
  const existingMedia = existingFound.doc;
  const input = guardMintedPatch(existingMedia, parsed.input);
  if (input instanceof Response) return input;
  if (changedSinceOpened(req, existingMedia)) return recordChangedResponse(await savedAdminMedia(db, existingMedia));

  const schedule = scheduleOnUpdate(input.publishAt, existingMedia.publishAt, new Date());
  if (!schedule.ok) return noStoreJson({ ok: false, error: schedule.error }, { status: 400 });

  const oldAsset = getStoredMediaAsset(existingMedia);
  const set: MediaSet = { ...(await buildMediaSet(db, oid, input)), ...schedule.set };

  if (input.video) {
    const duplicate = await findMediaWithVideo(db, input.video, oid);
    if (duplicate) {
      return noStoreJson({ ok: false, error: duplicateVideoMessage(duplicate) }, { status: 409 });
    }
  }

  const hidden = (set.isPublic ?? existingMedia.isPublic) === false;
  const usage = await checkPageUsage(db, existingMedia, oldAsset, input, hidden);
  if (usage instanceof Response) return usage;

  const change = await applyAssetChange(db, set, existingMedia, oldAsset, input);
  if (change instanceof Response) return change;

  const notWritten = await writeMediaChange(db, oid, set, change, oldAsset, existingMedia.posterPublicId);
  if (notWritten) return notWritten;
  // A new title moves the work's address; the old one forwards (DL1).
  await syncWorkName(db, oid);
  if (hidden) await retireWaitingDrafts(db, [existingMedia]);

  const { pageEdit, pagesNotUpdated } = await finishFileChange(db, usage, input, set, oldAsset, change);
  // A page that could not be cleared keeps the file public until the next save retries.
  const delivery =
    usage.hides && pagesNotUpdated.length ? null : await syncMediaDelivery(db, [String(oid)]);
  const deliveryError = deliveryFailureText(delivery?.failures ?? []);

  revalidateMediaSurfaces();
  if (pageEdit) revalidateSitePages();

  const saved = await db.collection("media").findOne({ _id: oid });
  queueImageWarm(saved);

  return noStoreJson({
    ok: true,
    ...(saved ? await savedAdminMedia(db, saved) : {}),
    ...(change.posterMissing ? { posterMissing: true } : {}),
    ...(pagesNotUpdated.length ? { pagesNotUpdated } : {}),
    ...(deliveryError ? { deliveryError } : {}),
  });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminObjectId(ctx);
  if (gate instanceof Response) return gate;
  const { oid } = gate;

  const db = await getDb();
  const found = await findByIdOr404(db, "media", oid);
  if (found instanceof Response) return found;
  const media = found.doc;
  const minted = await guardMintedDelete(media);
  if (minted) return minted;

  const mediaAsset = getStoredMediaAsset(media);
  const galleryDocs = await findPrivateGalleriesUsingMedia(db, String(oid));

  if (galleryDocs.length > 0) {
    return noStoreJson(
      {
        ok: false,
        error: formatPrivateGalleryMediaDeleteBlocker(galleryDocs),
      },
      { status: 409 }
    );
  }

  const [inUse] = await findMediaUsageConflicts(db, [media], { ignoreWaitingDrafts: true });
  if (inUse) {
    if (new URL(req.url).searchParams.get("detach") !== "1") return mediaInUseResponse([inUse]);

    const failed = await removeMediaUsages(db, [inUse]);
    revalidateSitePages();
    if (failed.length) return usageUpdateFailedResponse(failed, "Nothing was deleted.");

    const [stillInUse] = await findMediaUsageConflicts(db, [media], { ignoreWaitingDrafts: true });
    if (stillInUse) return mediaInUseResponse([stillInUse]);
  }

  const result = await db.collection("media").deleteOne({ _id: oid });
  if (!result.deletedCount) {
    return noStoreJson({ ok: false, error: "Delete failed" }, { status: 500 });
  }

  await retireWaitingDrafts(db, [media]);
  await deleteStoredMediaAsset(mediaAsset);
  await deletePosterUnlessShown(db, media.posterPublicId);

  revalidateMediaSurfaces();

  return noStoreJson({ ok: true });
}