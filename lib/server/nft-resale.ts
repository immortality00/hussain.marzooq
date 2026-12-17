import type { Db, Document } from "mongodb";
import { resaleSummary, type ResaleListing } from "@/lib/nft/history";
import { askRefusal, storedAsk, type ResaleAsk } from "@/lib/nft/resale";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { objktActiveListings } from "./objkt";
import { tzktBigMapValue, tzktBigMapValues, tzktWalletTokens } from "./tzkt";

// Collectors' listings of an artwork minted here, as the site buys them through objkt's marketplace (NFT3h). objkt's
// indexer finds them; every fact a purchase relies on is read again from the marketplace's own `asks` big map and
// the seller's balance on TzKT, never taken from the indexer or a browser.

export type AskRead = { state: "ok"; ask: ResaleAsk } | { state: "refused"; reason: string };

const { objktMarketplace, collection } = TEZOS_CONTRACTS;

/** One listing of `tokenId` as the chain holds it now, or why the site won't buy it. */
export async function readResaleAsk(tokenId: number, askId: number, royaltyPercent: number, now = new Date()): Promise<AskRead> {
  // An ask the marketplace no longer holds (sold in full, retracted) reads as null.
  const ask = storedAsk(await tzktBigMapValue(objktMarketplace, "asks", String(askId)));
  if (!ask) return { state: "refused", reason: "This listing has sold or been taken down." };
  const refusal = askRefusal(ask, tokenId, royaltyPercent, now);
  if (refusal) return { state: "refused", reason: refusal };
  // The marketplace moves the seller's copies only when bought: the listing can outlast them.
  const held = (await tzktWalletTokens(ask.seller, collection)).get(String(tokenId)) ?? 0;
  const editions = Math.min(ask.editions, held);
  if (editions < 1) return { state: "refused", reason: "The seller no longer holds it." };
  return { state: "ok", ask: { id: askId, tokenId, seller: ask.seller, priceMutez: ask.priceMutez, editions } };
}

/**
 * Collectors' listings from objkt's indexer, by token id, with those the site can buy corrected by the marketplace's
 * own record (its `asks` big map, read on TzKT): the index can trail a purchase by minutes — over 3 on Shadownet
 * (NFT2d Gate 2, 2026-12-17: the background sync put a listing just bought back on its card) — and a listing bought
 * out or taken down must not stay on show. When TzKT can't be read, the indexer's listings stand as they are.
 */
export async function correctListings(byToken: Map<string, ResaleListing[]>): Promise<Map<string, ResaleListing[]>> {
  const ids = [...new Set([...byToken.values()].flat().flatMap((listing) => (listing.ask === undefined ? [] : [String(listing.ask)])))];
  if (!ids.length) return byToken;
  const stored = await tzktBigMapValues(objktMarketplace, "asks", ids).catch(() => null);
  if (!stored) return byToken;
  const correct = (listing: ResaleListing): ResaleListing[] => {
    if (listing.ask === undefined) return [listing];
    const ask = storedAsk(stored.get(String(listing.ask)));
    if (!ask || ask.editions < 1) return [];
    return [{ ...listing, priceMutez: ask.priceMutez, editions: Math.min(listing.editions, ask.editions) }];
  };
  return new Map([...byToken].map(([key, listings]) => [key, listings.flatMap(correct)]));
}

/** One artwork's resale listings, corrected as above (after a purchase of one of them). */
export async function resaleListings(tokenId: number): Promise<ResaleListing[]> {
  const key = String(tokenId);
  return (await correctListings(await objktActiveListings([key]))).get(key) ?? [];
}

/**
 * After a listing of the artwork was bought: its resale summary (the card's "Resale from X") from the listings as
 * they stand now. Unchanged when objkt or TzKT can't be read — the background sync settles it within minutes.
 * New listings move the artwork's read time on (`nft.chain.readAt`): the page keeps whichever copy of an artwork was
 * read last (newerItem), and a sale between collectors changes nothing else it compares (NFT2d Gate 2, 2026-12-17:
 * the card kept offering the listing just bought).
 */
export async function refreshResale(db: Db, artwork: { doc: Document; tokenId: number }): Promise<{ doc: Document; changed: boolean }> {
  const listings = await resaleListings(artwork.tokenId).catch(() => null);
  if (!listings) return { doc: artwork.doc, changed: false };
  const resale = resaleSummary(listings);
  const nft = (artwork.doc.nft ?? {}) as Document;
  if (JSON.stringify(resale) === JSON.stringify(nft.resale ?? null)) return { doc: artwork.doc, changed: false };
  const readAt = new Date().toISOString();
  const chain = nft.chain && typeof nft.chain === "object" ? { ...nft.chain, readAt } : null;
  await db.collection("media").updateOne({ _id: artwork.doc._id }, { $set: { "nft.resale": resale, ...(chain ? { "nft.chain.readAt": readAt } : {}) } });
  return { doc: { ...artwork.doc, nft: { ...nft, resale, ...(chain ? { chain } : {}) } }, changed: true };
}
