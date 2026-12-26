import type { Db } from "mongodb";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { artworkTitles } from "./nft-names";
import { offersHolding } from "./nft-offers";
import { tzktWalletTokens } from "./tzkt";

// The copies of this collection a wallet holds, for the admin's Copies in this wallet: each with the artwork it is
// on the site (any state, hidden included), or none when the token has no item here.

export type WalletCopy = {
  tokenId: number;
  /** How many copies the wallet holds. */
  count: number;
  mediaId: string | null;
  title: string;
  /** The edition's size (null for an open edition), and whether it is a 1/1 carrying the commercial rights mark. */
  cap: number | null;
  commercial: boolean;
  /** Offers on the artwork still holding their makers' tez: its copies can't be burned until they end (NFT3i). */
  offers: number;
};

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

export async function walletCopies(db: Db, wallet: string): Promise<WalletCopy[]> {
  const held = await tzktWalletTokens(wallet, TEZOS_CONTRACTS.collection);
  if (!held.size) return [];
  const ids = [...held.keys()].map(Number).filter((id) => Number.isSafeInteger(id) && id >= 0);
  const docs = await db
    .collection("media")
    .find({ "nft.onchain.contract": TEZOS_CONTRACTS.collection, "nft.onchain.tokenId": { $in: ids } })
    .project({ title: 1, nft: 1 })
    .toArray();
  const byToken = new Map(docs.map((doc) => [record(record(doc.nft).onchain).tokenId as number, doc]));
  const [offers, titles] = await Promise.all([offersHolding(ids), artworkTitles(db, ids, byToken)]);
  return ids
    .map((tokenId) => {
      const doc = byToken.get(tokenId);
      const chain = record(record(doc?.nft).chain);
      const edition = record(record(chain.facts).edition);
      const cap = typeof edition.cap === "number" ? edition.cap : null;
      return {
        tokenId,
        count: held.get(String(tokenId)) ?? 0,
        mediaId: doc ? String(doc._id) : null,
        title: titles.get(tokenId)!,
        cap,
        commercial: chain.commercial === true,
        offers: offers.get(tokenId) ?? 0,
      };
    })
    .sort((a, b) => b.tokenId - a.tokenId);
}
