import type { Db } from "mongodb";
import { artworkActivity, forgetAfterOperation } from "./nft-activity";
import { keepHistory, MINTED_HERE, readKeptHistories } from "./nft-kept";

type MintedDoc = { nft: { onchain: { tokenId: number; metadataUri?: unknown }; chain?: { readAt?: unknown } } };

/**
 * Reads again the histories of artworks never read, or whose chain facts have moved since (a sale, an offer), a few a
 * run: each is about ten small requests. True when any changed.
 */
export async function refreshKeptHistories(db: Db, limit = 4): Promise<boolean> {
  const docs = await db
    .collection("media")
    .find(MINTED_HERE)
    .project<MintedDoc>({ "nft.onchain.tokenId": 1, "nft.onchain.metadataUri": 1, "nft.chain.readAt": 1 })
    .toArray();
  const kept = await readKeptHistories(db, docs.map((doc) => doc.nft.onchain.tokenId));
  const due = docs.filter((doc) => {
    const entry = kept.get(doc.nft.onchain.tokenId);
    const movedAt = typeof doc.nft.chain?.readAt === "string" ? Date.parse(doc.nft.chain.readAt) : 0;
    return !entry || movedAt > entry.checkedAt.getTime();
  });
  let changed = false;
  for (const doc of due.slice(0, limit)) {
    const { tokenId, metadataUri } = doc.nft.onchain;
    if (typeof metadataUri !== "string") continue;
    forgetAfterOperation(tokenId, []);
    const { history, complete } = await artworkActivity({ tokenId, metadataUri });
    if (complete) changed = (await keepHistory(db, tokenId, history, new Date())) || changed;
  }
  return changed;
}
