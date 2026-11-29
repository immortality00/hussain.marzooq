import type { Document } from "mongodb";
import { noStoreJson } from "@/app/api/_lib/common";
import type { MediaPatchInput } from "./parse-media-patch";

// A media item registered on-chain from this site: its token can't change, so neither can what the site
// says about it. Saving it keeps the stored NFT fields whatever the browser sends; its file stays; it stays
// an NFT; and it can't be deleted while its token can still sell (retire it first, or hide it).

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

export const isMintedItem = (doc: Document | null | undefined) =>
  typeof doc?.nft?.onchain?.tokenId === "number";

export function guardMintedPatch(existing: Document, input: MediaPatchInput): Response | MediaPatchInput {
  if (!isMintedItem(existing)) return input.nftError ? refuse(400, input.nftError) : input;
  if (!input.categories.includes("nft")) return refuse(400, "A minted artwork stays in NFT.");
  if (input.isEmbed || (input.incomingAsset && input.incomingAsset.publicId !== existing.publicId)) {
    return refuse(400, "A minted artwork's file can't be replaced.");
  }
  return { ...input, nft: existing.nft, nftError: null };
}

export function guardMintedDelete(existing: Document): Response | null {
  if (!isMintedItem(existing) || existing.nft?.chain?.retired === true) return null;
  return refuse(409, "A registered artwork can't be deleted. Retire it first, or hide it.");
}
