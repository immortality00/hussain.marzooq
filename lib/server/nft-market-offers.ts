import type { Db, Document } from "mongodb";
import { isExpired } from "@/lib/nft/offers";
import { marketOfferOf, marketOfferRefusal, storedMarketOffer, type MarketOffer, type StoredMarketOffer } from "@/lib/nft/market-offers";
import { FINAL_DEPTH, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { parseChainEdition, parseMutez } from "@/lib/nft/token-state";
import { MINTED_HERE } from "./nft-kept";
import { tzktBigMapValues } from "./tzkt";
import { tzktMarketOfferCalls, tzktMarketOffers, tzktWrappedFunds } from "./tzkt-market";

// Collectors' offers on objkt for the artworks minted here (NFT3k), found on the chain: every offer made on objkt since
// the last look, those on this collection kept by their number, then each read again from the marketplace itself. objkt's
// own index isn't asked, so an offer shows while objkt is down, and none is missed. nft-market-sync.ts keeps them.

const { collection, offers: offersContract, since } = TEZOS_CONTRACTS;
const PAGE = 1000;
const PAGES = 5;

/** What has been read so far, in "nft_chain": the last call looked at, and the offers on this collection still open. */
type MarketDoc = { _id: string; cursor: number | null; open: number[]; checkedAt: Date };
const MARKET_ID = `market-offers:${collection}`;
const records = (db: Db) => db.collection<MarketDoc>("nft_chain");

/** The final offer calls after `cursor`: the offers on this collection among them, and where the next look starts. */
async function newOffers(cursor: number | null): Promise<{ ids: number[]; cursor: number | null }> {
  const ids: number[] = [];
  let at = cursor;
  for (let page = 0; page < PAGES; page += 1) {
    const { calls, head } = await tzktMarketOfferCalls(at === null ? { since } : { after: at }, PAGE);
    for (const call of calls) {
      if (call.level > head - FINAL_DEPTH) return { ids, cursor: at };
      at = call.id;
      const offer = storedMarketOffer(call.key, call.value);
      if (offer?.contract === collection) ids.push(offer.id);
    }
    if (calls.length < PAGE) break;
  }
  return { ids, cursor: at };
}

/** Those whose money is there: tez waits on the marketplace, oXTZ must still be in the maker's wallet. */
async function payable(offers: StoredMarketOffer[]): Promise<StoredMarketOffer[]> {
  const makers = offers.filter((offer) => offer.currency === "oXTZ").map((offer) => offer.maker);
  if (!makers.length) return offers;
  const funds = await tzktWrappedFunds(makers);
  return offers.filter((offer) => offer.currency !== "oXTZ" || (funds.get(offer.maker) ?? 0) >= offer.amountMutez);
}

export type MarketRead = {
  /** The offers the site shows, by token id. */
  byToken: Map<number, MarketOffer[]>;
  /** Offers for any artwork of the collection: alerted, never shown on an artwork. */
  anyArtwork: StoredMarketOffer[];
  /** Every offer on the collection still open on objkt, shown or not. */
  open: number[];
};

/** Every offer on the collection open on objkt now. Throws when the chain can't be read: never "none" by mistake. */
export async function readMarketOffers(db: Db, now = new Date()): Promise<MarketRead> {
  const before = await records(db).findOne({ _id: MARKET_ID });
  const found = await newOffers(before?.cursor ?? null);
  const known = [...new Set([...(before?.open ?? []), ...found.ids])];
  const values = known.length ? await tzktMarketOffers(known) : new Map<number, unknown>();
  const open = known.filter((id) => values.has(id));
  await records(db).updateOne({ _id: MARKET_ID }, { $set: { cursor: found.cursor, open, checkedAt: now } }, { upsert: true });

  const stored = open.map((id) => storedMarketOffer(String(id), values.get(id))).filter((offer): offer is StoredMarketOffer => offer !== null);
  const paid = await payable(stored.filter((offer) => offer.contract === collection && !isExpired(offer, now)));
  const keys = [...new Set(paid.flatMap(({ tokenId }) => (tokenId === null ? [] : [String(tokenId)])))];
  const [editions, royalties] = keys.length
    ? await Promise.all([tzktBigMapValues(collection, "editions", keys), tzktBigMapValues(offersContract, "royalties", keys)])
    : [new Map<string, unknown>(), new Map<string, unknown>()];

  const byToken = new Map<number, MarketOffer[]>();
  for (const offer of paid) {
    if (offer.tokenId === null) continue;
    const edition = parseChainEdition(editions.get(String(offer.tokenId)));
    if (!edition || edition.retired) continue;
    const artwork = { tokenId: offer.tokenId, royaltyBps: parseMutez(royalties.get(String(offer.tokenId))) ?? 0, floorMutez: edition.floorMutez };
    if (marketOfferRefusal(offer, artwork, now)) continue;
    byToken.set(offer.tokenId, [...(byToken.get(offer.tokenId) ?? []), marketOfferOf(offer)]);
  }
  const lowest = await lowestFloor(db);
  const anyArtwork = paid.filter((offer) => offer.tokenId === null && offer.currency && !offer.special && offer.amountMutez >= lowest);
  return { byToken, anyArtwork, open };
}

type MintedDoc = { _id: Document["_id"]; nft: { onchain: { tokenId: number }; marketOffers?: unknown; chain?: { readAt?: unknown; facts?: { edition?: { floorMutez?: unknown } } } } };
/** The artworks minted here, with the offers last kept with each. */
export const mintedWithOffers = (db: Db) =>
  db
    .collection("media")
    .find(MINTED_HERE)
    .project<MintedDoc>({ "nft.onchain.tokenId": 1, "nft.marketOffers": 1, "nft.chain.readAt": 1, "nft.chain.facts.edition.floorMutez": 1 })
    .toArray();

/** The lowest absolute minimum among the artworks: an offer for any of them under it isn't worth an alert. */
async function lowestFloor(db: Db): Promise<number> {
  const floors = (await mintedWithOffers(db)).map((doc) => doc.nft.chain?.facts?.edition?.floorMutez).filter((floor): floor is number => typeof floor === "number");
  return floors.length ? Math.min(...floors) : 1;
}

export type MarketOfferRead = { state: "ok"; offer: MarketOffer } | { state: "refused"; reason: string };

/** One offer as the chain holds it now, just before a holder accepts it, or why the site won't. */
export async function readMarketOffer(
  offerId: number,
  artwork: { tokenId: number; royaltyBps: number; floorMutez: number },
  now = new Date()
): Promise<MarketOfferRead> {
  const offer = storedMarketOffer(String(offerId), (await tzktMarketOffers([offerId])).get(offerId));
  if (!offer) return { state: "refused", reason: "This offer has already ended." };
  const refusal = marketOfferRefusal(offer, artwork, now);
  if (refusal) return { state: "refused", reason: refusal };
  if (!(await payable([offer])).length) return { state: "refused", reason: "The wallet that made this offer no longer has the oXTZ for it." };
  return { state: "ok", offer: marketOfferOf(offer) };
}
