import { unstable_cache } from "next/cache";
import type { HistoryRow } from "@/lib/nft/history";
import { NFT_HISTORY_TAG } from "@/lib/nft/history-cache";
import { getDb } from "./db";
import { MINTED_HERE, readKeptHistories } from "./nft-kept";
import { publicNftFilter } from "./public-nfts";
import { buildFallback } from "./public-read";

// The histories kept of the artworks on the NFT page, handed to it before any window opens.

type MintedDoc = { _id: unknown; nft: { onchain: { tokenId: number } } };

/** Every public artwork's kept history, by its media id: from the cache until one changes (revalidateNftHistory). */
const cachedHistories = unstable_cache(
  async (): Promise<Record<string, HistoryRow[]>> => {
    const db = await getDb();
    const docs = await db
      .collection("media")
      .find({ ...publicNftFilter(), ...MINTED_HERE })
      .project<MintedDoc>({ "nft.onchain.tokenId": 1 })
      .toArray();
    const kept = await readKeptHistories(db, docs.map((doc) => doc.nft.onchain.tokenId));
    return Object.fromEntries(
      docs.flatMap((doc) => {
        const entry = kept.get(doc.nft.onchain.tokenId);
        return entry ? [[String(doc._id), entry.history]] : [];
      })
    );
  },
  ["nft-histories"],
  { tags: [NFT_HISTORY_TAG], revalidate: 86_400 }
);

export async function readPublicHistories(): Promise<Record<string, HistoryRow[]>> {
  try {
    return await cachedHistories();
  } catch (error) {
    return buildFallback(error, {});
  }
}
