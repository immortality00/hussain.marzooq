import { ObjectId, type Db, type Document } from "mongodb";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { readTokenStates } from "./nft-chain";
import { markRead, readRecently, type ListedArtwork } from "./nft-listing";
import { chainChanged, chainUpdate } from "./nft-sync";
import { publicNftFilter } from "./public-nfts";

// The cart's artworks as checkout needs them, fresh from the chain: before the wallet opens (has anything
// changed?) and after the purchase (has TzKT got all of it?). All of them are read together (five TzKT requests,
// lib/server/nft-chain.ts). A browser only names the artworks and, afterwards, the operation to look up.

const tokenIdOf = (doc: Document): number | null => {
  const tokenId = doc.nft?.onchain?.tokenId;
  return typeof tokenId === "number" && Number.isSafeInteger(tokenId) && tokenId >= 0 ? tokenId : null;
};

/** The public NFTs minted here among `ids`, in the order asked; any other id (hidden, retired, sold elsewhere) is left out. */
export async function findListedArtworks(db: Db, ids: string[]): Promise<ListedArtwork[]> {
  const docs = await db
    .collection("media")
    .find({ ...publicNftFilter(), _id: { $in: ids.map((id) => new ObjectId(id)) }, "nft.onchain.contract": TEZOS_CONTRACTS.collection })
    .toArray();
  const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
  return ids.flatMap((id) => {
    const doc = byId.get(id);
    const tokenId = doc ? tokenIdOf(doc) : null;
    return doc && tokenId !== null ? [{ doc, tokenId }] : [];
  });
}

/**
 * Re-reads the artworks' tokens and keeps their facts, in the order given. `changed` when anything a page shows
 * moved (the caller then refreshes the pages). Artworks read here within the last 10 s keep their stored facts,
 * unless `force` (a purchase being confirmed).
 */
export async function refreshListedArtworks(
  db: Db,
  artworks: ListedArtwork[],
  { force = false }: { force?: boolean } = {}
): Promise<{ docs: Document[]; changed: boolean }> {
  const stale = artworks.filter((artwork) => force || !readRecently(String(artwork.doc._id)));
  if (!stale.length) return { docs: artworks.map((artwork) => artwork.doc), changed: false };
  const states = await readTokenStates(stale.map((artwork) => artwork.tokenId));
  markRead(stale.map((artwork) => String(artwork.doc._id)));

  const now = new Date();
  let changed = false;
  const docs: Document[] = [];
  for (const artwork of artworks) {
    const state = stale.includes(artwork) ? states.get(artwork.tokenId) : undefined;
    const update = state ? chainUpdate(state, now) : null;
    if (!update || !chainChanged(artwork.doc.nft, update)) {
      docs.push(artwork.doc);
      continue;
    }
    await db.collection("media").updateOne({ _id: artwork.doc._id }, { $set: update });
    changed = true;
    docs.push((await db.collection("media").findOne({ _id: artwork.doc._id })) ?? artwork.doc);
  }
  return { docs, changed };
}
