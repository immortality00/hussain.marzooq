import type { Db, Document } from "mongodb";
import { keptMarketOffers, type MarketOffer } from "@/lib/nft/market-offers";
import { mintedWithOffers, readMarketOffers, type MarketRead } from "./nft-market-offers";

// The offers collectors made on objkt, kept with each artwork's item (`nft.marketOffers`), apart from those on his own
// offers contract (`nft.chain.facts.offers`): what a page shows before the chain is read again.

export type MarketSync = MarketRead & { changed: boolean };

/**
 * Reads them and keeps each artwork's with its item; `changed` when what a page shows moved (the caller refreshes the
 * pages). A change moves the artwork's read time on, so an open page takes the newer copy (newerItem).
 */
export async function syncMarketOffers(db: Db, now = new Date()): Promise<MarketSync> {
  const read = await readMarketOffers(db, now);
  lastSync = Date.now();
  let changed = false;
  for (const doc of await mintedWithOffers(db)) {
    const next = read.byToken.get(doc.nft.onchain.tokenId) ?? [];
    if (JSON.stringify(next) === JSON.stringify(doc.nft.marketOffers ?? [])) continue;
    const moved = doc.nft.chain?.readAt ? { "nft.chain.readAt": now.toISOString() } : {};
    await db.collection("media").updateOne({ _id: doc._id }, { $set: { "nft.marketOffers": next, ...moved } });
    changed = true;
  }
  return { ...read, changed };
}

const SYNC_EVERY_MS = 60_000;
let lastSync = 0;

/** The same when a minute has passed on this server instance (a window opening); null when it hasn't. */
export async function syncMarketOffersIfDue(db: Db): Promise<MarketSync | null> {
  if (Date.now() - lastSync < SYNC_EVERY_MS) return null;
  lastSync = Date.now();
  return syncMarketOffers(db);
}

/** For tests: the next look is due. */
export function forgetMarketSync() {
  lastSync = 0;
}

/** An item's offers on objkt, as last kept. */
export const marketOffersOf = (doc: Document | null | undefined) => keptMarketOffers(doc?.nft?.marketOffers);

/** Every item's, as last kept: shown when the chain can't be read for them now. */
export async function keptMarketRead(db: Db): Promise<Map<number, MarketOffer[]>> {
  const kept = (await mintedWithOffers(db)).map((doc) => [doc.nft.onchain.tokenId, marketOffersOf(doc)] as const);
  return new Map(kept.filter(([, offers]) => offers.length > 0));
}
