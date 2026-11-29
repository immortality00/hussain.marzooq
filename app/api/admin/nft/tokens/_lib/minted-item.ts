import type { Db, Document } from "mongodb";
import { ObjectId } from "mongodb";

/** A media item registered from this site, and its token id; null for anything else. */
export async function findMintedItem(db: Db, id: string): Promise<{ doc: Document; tokenId: number } | null> {
  const doc = await db.collection("media").findOne({ _id: new ObjectId(id) });
  const tokenId = doc?.nft?.onchain?.tokenId;
  return doc && typeof tokenId === "number" && Number.isInteger(tokenId) ? { doc, tokenId } : null;
}
