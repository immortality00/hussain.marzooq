import type { Db } from "mongodb";
import { createMediaItem } from "@/app/api/media/create/_lib/create-media";
import { findRegistration } from "./nft-chain";
import { siteMintedNft } from "./nft-draft-chain";
import { moveDraft, nftDrafts, type NftDraftDoc } from "./nft-drafts";
import { deletePinataFile, listPinataFilesFor } from "./pinata";
import { keepTokenState } from "./nft-sync";
import { discardPendingUpload } from "./upload-ledger";

// The two ways out of a draft: the save (a registered artwork becomes a media item) or, while nothing
// can still land on-chain, the discard (its pinned files and site copy are deleted).

/** Tezos drops an operation that isn't included within max_operations_time_to_live (600 blocks: ~60 min). */
export const OPERATION_EXPIRY_MS = 90 * 60_000;

export type FinishResult = { ok: true; mediaId: string; created: boolean } | { ok: false; status: number; error: string };

export async function finishDraft(db: Db, draft: NftDraftDoc): Promise<FinishResult> {
  if (draft.state === "saved" && draft.mediaId) return { ok: true, mediaId: draft.mediaId, created: false };
  if (draft.state !== "registered" || !draft.media || !draft.mint) {
    return { ok: false, status: 409, error: "This artwork isn't registered on-chain yet." };
  }
  const created = await createMediaItem(db, draft.media, {
    nft: siteMintedNft(draft),
    mint: draft.mint as unknown as Record<string, unknown>,
    name: draft.slug ?? null,
    draftId: draft._id,
  });
  if (!created.ok) return { ok: false, status: created.status, error: created.error };
  const mediaId = String(created.found._id);
  await moveDraft(db, draft._id, ["registered"], { state: "saved", mediaId });
  // Its chain facts, or an artwork minted without a price would show no Make an offer until the next sync. A read that
  // fails never fails the save: the sync, within minutes, reads it again.
  const tokenId = draft.onchain?.tokenId;
  if (typeof tokenId === "number") {
    await keepTokenState(db, created.found, tokenId).catch((error: unknown) => console.error("[nft-finish] chain facts not read", error));
  }
  return { ok: true, mediaId, created: created.created };
}

/**
 * Deletes a draft that can never be registered. Never while its registration could still land:
 * `notSent` (the wallet refused before anything left it) on a draft never submitted, the chain refused
 * it, or it was last moved long enough ago that any operation sent for it has expired.
 */
export async function discardDraft(db: Db, draft: NftDraftDoc, notSent: boolean) {
  if (draft.state === "registered" || draft.state === "saved") {
    return { ok: false as const, status: 409, error: "This artwork is registered on-chain: finish saving it instead." };
  }
  if (draft.mint) {
    const check = await findRegistration(draft.mint.metadataUri);
    if (check.state === "final" || check.state === "waiting") {
      return { ok: false as const, status: 409, error: "Its registration is on the chain. Finish saving it instead." };
    }
    const expired = Date.now() - draft.updatedAt.getTime() > OPERATION_EXPIRY_MS;
    const safe = check.state === "failed" || expired || (notSent && draft.state === "built");
    if (!safe) {
      return { ok: false as const, status: 409, error: "Its registration may still land: it can be discarded 90 minutes after it was sent." };
    }
  }
  await removeDraftFiles(db, draft);
  await nftDrafts(db).deleteOne({ _id: draft._id, state: { $in: ["open", "built", "submitted"] } });
  return { ok: true as const };
}

export async function removeDraftFiles(db: Db, draft: NftDraftDoc) {
  const files = await listPinataFilesFor(String(draft._id));
  await Promise.allSettled(files.map((file) => deletePinataFile(file.id)));
  const sitePublicId = draft.media?.asset?.publicId;
  // The draft is the copy's only owner; take it off the draft first so the ledger sees it as unused.
  if (sitePublicId) {
    await nftDrafts(db).updateOne({ _id: draft._id }, { $unset: { media: "" } });
    await discardPendingUpload(db, sitePublicId);
  }
}
