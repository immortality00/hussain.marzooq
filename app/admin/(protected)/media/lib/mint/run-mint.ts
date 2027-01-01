import { leftAsItIs } from "@/components/shared/upload/upload-notes";
import { cleanupUploadedAsset } from "@/lib/client/cleanup-uploaded-asset";
import { uploadFileToCloudinary } from "@/lib/client/cloudinary-direct-upload";
import { buildMintMetadata, discardMintDraft, finishMintDraft, newMintDraft, pinArtworkFolder } from "@/lib/client/nft-admin-api";
import { makeRenditions } from "@/lib/client/nft-renditions";
import { siteCopyOf, withPhotoDetails } from "@/lib/client/photo-upload";
import { uploadToPinata } from "@/lib/client/pinata-upload";
import { royaltiesAlong } from "@/lib/client/royalties-along";
import { nextTokenId, sendCalls } from "@/lib/client/tezos-wallet";
import { getCloudinaryMediaFolderForCategory } from "@/lib/cloudinary-folders";
import { registerCall, setRoyaltyCall } from "@/lib/nft/contract-calls";
import { chainFailure } from "@/lib/nft/contract-errors";
import { isRegistrableUri } from "@/lib/nft/ipfs-cid";
import { royaltyPercentOf } from "@/lib/nft/mint-fields";
import { royaltyBps } from "@/lib/nft/offers";
import type { PhotoDetails } from "@/lib/photo-details";
import type { MintEdition } from "@/lib/nft/mint-fields";
import type { SavedMedia } from "../media-store";
import { BEFORE_WALLET, MINT_STEP_NAME, type MintStep } from "./mint-steps";
import { waitForRegistration } from "./wait-for-chain";

export type MintRequest = {
  /** The original; an interactive artwork's cover. */
  file: File;
  /** An interactive artwork's page. */
  page: File | null;
  /** What a photo says about him: brought up to date in the original before it goes up, since it stays for good. */
  details: PhotoDetails;
  /** The item's own fields (title, tags, people, place…), without the file. */
  media: Record<string, unknown>;
  edition: MintEdition;
  choices: { royalty: string; showPeople: boolean; free: boolean; commercial: boolean };
};

/** What more there is to say of the step under way: how much of the original has gone up, where the registration is on
 * the chain, or what goes along with it (royalties sent on to the payout wallet). */
export type MintDetail =
  | { kind: "upload"; percent: number }
  | { kind: "blocks"; level: number | null; head: number | null }
  | { kind: "along"; text: string };

export type MintOutcome =
  | { ok: true; saved: SavedMedia; tokenId: number; along: string | null; left: string | null }
  | { ok: false; error: string; registeredDraftId: string | null };

// `whole`: the message is complete and nothing is undone (the registration may be, or is, on the chain).
class Stop extends Error {
  constructor(message: string, readonly notSent: boolean, readonly whole = false) {
    super(message);
  }
}

const reason = (error: unknown) => (error instanceof Error && error.message ? error.message : "no reason given");

/**
 * Pins the files, uploads the site copy, builds the metadata, has the wallet register it, waits until the
 * chain's registration is final and saves the item. Anything before the registration is undone on failure;
 * nothing after it ever registers again (a retry only saves).
 */
export async function runMint(
  request: MintRequest,
  onStep: (step: MintStep) => void,
  onDetail?: (detail: MintDetail) => void
): Promise<MintOutcome> {
  let step = "files" as MintStep;
  let draftId: string | null = null;
  let sitePublicId: string | null = null;
  let built = false;
  const go = (next: MintStep) => {
    step = next;
    onStep(next);
  };

  try {
    go("files");
    // An interactive artwork's cover is part of its folder, and goes up as it was made.
    const original = request.page ? { file: request.file, left: null } : await withPhotoDetails(request.file, request.details);
    const renditions = await makeRenditions(original.file);
    draftId = await newMintDraft();

    go("ipfs");
    const artifact = request.page
      ? { id: await pinArtworkFolder({ draftId, page: request.page, cover: request.file }), folder: true }
      : { ...(await uploadOriginal(draftId, original.file, onDetail)), ...renditions.original, size: original.file.size };
    const display = await uploadToPinata({ draftId, kind: "display", file: renditions.display.blob, fileName: "display.jpg" });
    const thumbnail = await uploadToPinata({ draftId, kind: "thumbnail", file: renditions.thumbnail.blob, fileName: "thumbnail.jpg" });

    go("site");
    const site = await uploadFileToCloudinary(await siteCopyOf(original.file), getCloudinaryMediaFolderForCategory("nft"));
    sitePublicId = site.publicId;

    go("metadata");
    const { metadataUri, registration } = await buildMintMetadata({
      draftId,
      files: {
        artifact,
        display: { id: display.id, width: renditions.display.width, height: renditions.display.height, size: renditions.display.blob.size },
        thumbnail: { id: thumbnail.id, width: renditions.thumbnail.width, height: renditions.thumbnail.height, size: renditions.thumbnail.blob.size },
      },
      edition: request.edition,
      choices: request.choices,
      media: {
        ...request.media,
        type: site.resourceType === "video" ? "video" : "image",
        secureUrl: site.secureUrl,
        publicId: site.publicId,
        resourceType: site.resourceType,
      },
    });
    built = true;
    if (!isRegistrableUri(metadataUri)) throw new Stop("the metadata link isn't one the contract accepts", true);

    go("wallet");
    // The registration and the artwork's royalty for offers a holder accepts (NFT3i), in one approval.
    const royalty = royaltyPercentOf(request.choices.royalty);
    const calls = [registerCall(metadataUri, registration)];
    if (royalty !== null) calls.push(setRoyaltyCall(await nextTokenId(), royaltyBps(royalty)));
    const sent = await sendCalls(calls, {
      extra: royaltiesAlong(),
      onAsking: (extra) => {
        if (extra) onDetail?.({ kind: "along", text: extra.asking });
      },
    }).catch((error: unknown) => {
      // A wallet that timed out may still have sent it: only a clear refusal counts as nothing sent.
      if (/time.?out/i.test(reason(error))) {
        throw new Stop(
          "Not finished — the wallet didn't answer in time. If it sent the mint, it will show under Unfinished mints on the Collections page.",
          false,
          true
        );
      }
      throw new Stop(chainFailure(error).text, true);
    });

    go("chain");
    onDetail?.({ kind: "blocks", level: null, head: null });
    const check = await waitForRegistration(draftId, sent.hash, (pending) =>
      onDetail?.({ kind: "blocks", level: pending.level ?? null, head: pending.head ?? null })
    );
    if (check.state === "timeout") {
      throw new Stop("Not final yet — the mint was sent. It will show under Unfinished mints on the Collections page.", false, true);
    }
    if (check.state !== "registered" && check.state !== "saved") throw new Stop(("error" in check && check.error) || "refused", false);

    go("saving");
    const saved = await finishMintDraft(draftId).catch((error: unknown) => {
      throw new Stop(`Minted, but not saved — ${reason(error).replace(/\.$/, "")}. Save again to finish.`, false, true);
    });
    return { ok: true, saved, tokenId: Number(check.tokenId), along: sent.extra?.done ?? null, left: original.left && leftAsItIs([request.file.name], original.left) };
  } catch (error) {
    const stop = error instanceof Stop ? error : new Stop(reason(error), true);
    if (stop.whole) return { ok: false, error: stop.message, registeredDraftId: step === "saving" ? draftId : null };
    await undo(draftId, built ? null : sitePublicId, BEFORE_WALLET.includes(step) || stop.notSent);
    return { ok: false, error: `Not minted — ${MINT_STEP_NAME[step]}: ${stop.message.replace(/\.$/, "")}. Nothing was saved.`, registeredDraftId: null };
  }
}

const uploadOriginal = (draftId: string, file: File, onDetail?: (detail: MintDetail) => void) =>
  uploadToPinata({
    draftId,
    kind: "artifact",
    file,
    fileName: file.name,
    onProgress: (sent, total) => onDetail?.({ kind: "upload", percent: Math.min(100, Math.floor((sent / total) * 100)) }),
  });

// Deletes what a failed mint left: its pinned files (and, once built, its site copy) through the draft.
async function undo(draftId: string | null, sitePublicId: string | null, notSent: boolean) {
  if (sitePublicId) cleanupUploadedAsset({ publicId: sitePublicId });
  if (draftId) await discardMintDraft(draftId, notSent).catch(() => undefined);
}
