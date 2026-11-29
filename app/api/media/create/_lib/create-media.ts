import type { Db, Document, ObjectId } from "mongodb";
import { revalidateMediaSurfaces } from "@/app/api/_lib/revalidate";
import { duplicateVideoMessage, findMediaWithVideo, resolvePeopleSelection } from "@/app/api/_lib/media";
import { scheduleOnCreate } from "@/lib/media-schedule";
import { queueImageWarm } from "@/lib/server/cloudinary-warm";
import { deliveryFailureText, syncMediaDelivery } from "@/lib/server/media-delivery";
import { draftAfterSave } from "@/lib/server/media-drafts";
import { syncWorkName } from "@/lib/server/media-names";
import { getPrivateGalleryTitlesForMedia } from "@/lib/server/private-gallery-admin";
import { storeVideoPoster } from "@/lib/server/video-posters";
import type { MediaCreateInput } from "./parse-create";

export type CreatedMedia =
  | { ok: true; found: Document; created: boolean; posterMissing: boolean; deliveryError: string | null; draftError: string | null }
  | { ok: false; status: number; error: string };

/**
 * Writes a checked new item: people and gallery rules, its video thumbnail, its name in its address (DL1),
 * delivery, its blog draft (U7). `extra` sets fields the body never may: a minted NFT's chain data, and
 * the name its mint reserved (`name`, held by `draftId`). A schedule that has passed meanwhile (a mint
 * finished later) publishes now.
 */
export async function createMediaItem(
  db: Db,
  input: MediaCreateInput,
  extra: { nft?: Record<string, unknown>; mint?: Record<string, unknown>; name?: string | null; draftId?: ObjectId } = {}
): Promise<CreatedMedia> {
  const now = new Date();
  const schedule = scheduleOnCreate(input.publishAt ?? null, now);
  const scheduled = schedule.ok ? schedule.set : { publishAt: null };

  if (input.video) {
    const duplicate = await findMediaWithVideo(db, input.video);
    if (duplicate) return { ok: false, status: 409, error: duplicateVideoMessage(duplicate) };
  }

  const resolvedPeople = await resolvePeopleSelection(db, { peopleIds: input.peopleIds });
  const existingByAsset = input.asset
    ? await db.collection("media").findOne({ publicId: input.asset.publicId }, { projection: { _id: 1 } })
    : null;
  const galleryTitles = existingByAsset ? await getPrivateGalleryTitlesForMedia(db, String(existingByAsset._id)) : [];
  const isPublic = resolvedPeople.gatedPersonName || galleryTitles.length > 0 ? false : input.requestedPublic;
  const poster = input.video ? await storeVideoPoster(db, input.video) : null;

  const doc = {
    type: input.asset?.type ?? input.type,
    title: input.title,
    description: input.description || null,
    ...input.mediaLocation,
    event: input.event || null,
    year: input.year,
    tags: input.tags,
    categories: input.categories,
    peopleIds: resolvedPeople.peopleIds,
    people: resolvedPeople.people,
    isPublic,
    appearances: input.appearances,
    nft: extra.nft ?? input.nft,
    ...(extra.mint ? { mint: extra.mint } : {}),
    secureUrl: input.asset?.secureUrl ?? null,
    publicId: input.asset?.publicId ?? null,
    resourceType: input.asset?.resourceType ?? null,
    embedUrl: input.embedUrl,
    posterUrl: poster?.url ?? null,
    posterPublicId: poster?.publicId ?? null,
    ...scheduled,
    order: input.order,
    updatedAt: now,
  };

  const col = db.collection("media");
  const keyFilter = input.video ? { type: "embed", embedUrl: input.embedUrl } : { publicId: input.asset?.publicId };
  const written = await col.updateOne(
    keyFilter,
    { $set: doc, ...("createdAt" in scheduled && scheduled.createdAt ? {} : { $setOnInsert: { createdAt: now } }) },
    { upsert: true }
  );
  const created = Boolean(written.upsertedId);

  const inserted = await col.findOne(keyFilter);
  if (!inserted) return { ok: false, status: 500, error: "Save failed" };
  await syncWorkName(db, inserted._id, { reserved: extra.name ?? null, draftId: extra.draftId ?? null });

  const delivery = await syncMediaDelivery(db, [String(inserted._id)]);
  const found = delivery.converted ? ((await col.findOne({ _id: inserted._id })) ?? inserted) : inserted;
  // A new item gets a blog draft (U7); batch upload asks for one draft for the batch instead.
  const draft = created && input.blogDraft ? await draftAfterSave(db, [String(found._id)]) : null;

  revalidateMediaSurfaces();
  queueImageWarm(found);

  return {
    ok: true,
    found,
    created,
    posterMissing: Boolean(input.video && !poster),
    deliveryError: deliveryFailureText(delivery.failures) || null,
    draftError: draft?.error ?? null,
  };
}
