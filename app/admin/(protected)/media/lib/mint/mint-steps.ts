// The steps Save runs for an artwork minted on hussain.art, each with the message the editor shows
// while it runs and the words a failure names it by.

import type { LinePool } from "@/lib/nft/progress-lines";

export type MintStep =
  | "files"
  | "ipfs"
  | "site"
  | "metadata"
  | "wallet"
  | "chain"
  | "saving"
  | "listing"
  | "listingChain";

export const MINT_STEP_TEXT: Record<MintStep, string> = {
  files: "Preparing the files…",
  ipfs: "Uploading the original to IPFS…",
  site: "Uploading the site copy…",
  metadata: "Building the metadata…",
  wallet: "Waiting for your wallet…",
  chain: "Waiting for the chain to confirm…",
  saving: "Saving…",
  listing: "Listing — waiting for your wallet…",
  listingChain: "Waiting for the chain to confirm the listing…",
};

export const MINT_STEP_NAME: Record<MintStep, string> = {
  files: "preparing the files",
  ipfs: "uploading to IPFS",
  site: "uploading the site copy",
  metadata: "building the metadata",
  wallet: "the wallet",
  chain: "the chain",
  saving: "saving",
  listing: "listing",
  listingChain: "the listing",
};

/** Which rotating lines each step shows in the mint window (lib/nft/progress-lines.ts). */
export const MINT_STEP_LINES: Record<MintStep, LinePool> = {
  files: "upload",
  ipfs: "upload",
  site: "upload",
  metadata: "metadata",
  wallet: "wallet",
  chain: "chain",
  saving: "save",
  listing: "wallet",
  listingChain: "list",
};

/** The mint window's track: the steps it shows, the listing's two only when the artwork is listed at mint. */
export function mintTrack(listed: boolean): { key: MintStep; label: string }[] {
  const steps = (["files", "ipfs", "site", "metadata", "wallet", "chain", "saving"] as MintStep[]).concat(
    listed ? ["listing", "listingChain"] : []
  );
  return steps.map((key) => ({ key, label: MINT_STEP_NAME[key] }));
}

/** Steps before the wallet: nothing can have reached the chain, so everything uploaded is deleted. */
export const BEFORE_WALLET: MintStep[] = ["files", "ipfs", "site", "metadata"];
