import type { Db, Document } from "mongodb";
import { VIDEO_COVER_TRANSFORM, videoFrameUrl } from "@/lib/cloudinary-delivery";
import { mediaAssetPath } from "@/lib/media-asset-path";
import type { HistoryRow } from "@/lib/nft/history";
import type { MarketOffer } from "@/lib/nft/market-offers";
import { canAcceptHeld, highestFirst, newestFirst, type OpenOffer } from "@/lib/nft/offers";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { priceShown, storedChainState, tokenStatus, type TokenChainState, type TokenStatus } from "@/lib/nft/token-state";
import { readTokenStates } from "./nft-chain";
import { readKeptHistories } from "./nft-kept";
import { marketOffersOf } from "./nft-market-sync";
import { artworkTitles, libraryTitle, unnamedArtwork } from "./nft-names";
import { tzktAllOffers, tzktOfferRoyalty, tzktOffersFor, tzktWalletTokens } from "./tzkt";

// The offers on an artwork minted here (NFT3i), read from the offers contract through TzKT: what the NFT window
// lists, and what the admin's guards count before an artwork's copies are destroyed or its item deleted. Kept 10 s
// per server instance for the window; a guard always reads fresh.

export type ArtworkOffers = {
  /** Offers still holding tez (open, or expired and not yet returned), newest first. */
  offers: OpenOffer[];
  /** The royalty recorded for offers a holder accepts, in basis points; null when none is (holders can't accept). */
  royalty: number | null;
};

const FRESH_MS = 10_000;
const kept = new Map<number, { at: number; offers: ArtworkOffers }>();

export async function readArtworkOffers(tokenId: number, { fresh = false }: { fresh?: boolean } = {}): Promise<ArtworkOffers> {
  const cached = kept.get(tokenId);
  if (!fresh && cached && Date.now() - cached.at < FRESH_MS) return cached.offers;
  const [open, royalty] = await Promise.all([tzktOffersFor([tokenId]), tzktOfferRoyalty(tokenId)]);
  const offers = { offers: newestFirst(open.get(tokenId) ?? []), royalty };
  if (kept.size > 500) kept.clear();
  kept.set(tokenId, { at: Date.now(), offers });
  return offers;
}

/** An artwork with offers on it, for the admin's Offers: what it is, and who can hand a copy over (who can accept). */
export type OfferedArtwork = {
  tokenId: number;
  mediaId: string | null;
  title: string;
  /** Its picture (a video's first frame); null when it has none. */
  image: string | null;
  /** Its listing now: the price while it can be collected at it, else null, and why. */
  priceMutez: number | null;
  status: TokenStatus;
  /** The edition's size (null: open) and the copies collected so far. */
  cap: number | null;
  sold: number;
  /** Copies the collection can still hand over, which the admin accepts for: null for an open edition still creating
   * them, 0 for none. */
  held: number | null;
  /** Copies the connected wallet holds itself. */
  owned: number;
  /** What a holder accepting pays the payout contract, in basis points; null when none is recorded (they can't accept). */
  royalty: number | null;
  /** A 1/1 carrying the commercial rights mark, which goes with its copy. */
  commercial: boolean;
  /** Highest first. */
  offers: OpenOffer[];
  /** Those made on objkt: accepted for a copy the wallet holds itself, ended only by their maker. */
  marketOffers: MarketOffer[];
  /** Its history as last read (the pop-up reads the chain behind it). */
  history: HistoryRow[];
};

const pictureOf = (doc: Document | undefined): string | null => {
  if (!doc || typeof doc.secureUrl !== "string") return null;
  if (doc.deliveryType === "authenticated") return doc.type === "video" ? null : mediaAssetPath(String(doc._id));
  return doc.type === "video" ? videoFrameUrl(doc.secureUrl, VIDEO_COVER_TRANSFORM) || null : doc.secureUrl;
};

/** One artwork's offers with what the admin's pop-up shows, from its chain state (just read, or as kept). */
function offeredArtwork(
  doc: Document | undefined,
  title: string,
  state: TokenChainState,
  now: Date,
  extra: { owned: number; history: HistoryRow[]; marketOffers: MarketOffer[] }
): OfferedArtwork | null {
  const { edition, sale, tokenId } = state;
  if (!edition) return null;
  const status = tokenStatus(state, now);
  return {
    tokenId,
    mediaId: doc ? String(doc._id) : null,
    title,
    image: pictureOf(doc),
    priceMutez: sale && priceShown(status) ? sale.priceMutez : null,
    status,
    cap: edition.cap,
    sold: edition.sold,
    held: !canAcceptHeld(edition, now) ? 0 : edition.cap === null ? null : edition.cap - edition.sold,
    royalty: state.offersRoyalty ?? null,
    commercial: edition.commercial,
    offers: highestFirst(state.offers ?? []),
    ...extra,
  };
}

const PICTURE_FIELDS = { title: 1, type: 1, secureUrl: 1, deliveryType: 1, nft: 1 };
// The two kinds are numbered apart, so an artwork with his own contract's offers comes before one with objkt's alone.
const newestOf = (offers: { id: number }[]) => Math.max(-1, ...offers.map((offer) => offer.id));
const lastOfferedFirst = (artworks: OfferedArtwork[]) =>
  artworks.sort((a, b) => newestOf(b.offers) - newestOf(a.offers) || newestOf(b.marketOffers) - newestOf(a.marketOffers));

/** Every offer still holding tez, by artwork, the one offered on last first; read fresh from the chain. `market`: those
 * made on objkt, as just read (readMarketOffers). */
export async function offeredArtworks(db: Db, wallet: string | null, market: Map<number, MarketOffer[]> = new Map()): Promise<OfferedArtwork[]> {
  const ids = [...new Set([...(await tzktAllOffers()).keys(), ...market.keys()])];
  if (!ids.length) return [];
  const [states, owned, docs, kept] = await Promise.all([
    readTokenStates(ids),
    wallet ? tzktWalletTokens(wallet, TEZOS_CONTRACTS.collection) : new Map<string, number>(),
    db
      .collection("media")
      .find({ "nft.onchain.contract": TEZOS_CONTRACTS.collection, "nft.onchain.tokenId": { $in: ids } })
      .project(PICTURE_FIELDS)
      .toArray(),
    readKeptHistories(db, ids),
  ]);
  const byToken = new Map(docs.map((doc) => [doc.nft?.onchain?.tokenId as number, doc]));
  const titles = await artworkTitles(db, ids, byToken);
  const now = new Date();
  const artworks = ids.map((tokenId) => {
    const state = states.get(tokenId);
    const extra = { owned: owned.get(String(tokenId)) ?? 0, history: kept.get(tokenId)?.history ?? [], marketOffers: highestFirst(market.get(tokenId) ?? []) };
    const artwork = state ? offeredArtwork(byToken.get(tokenId), titles.get(tokenId)!, state, now, extra) : null;
    // A partial answer would hide Accept: say so instead.
    if (!artwork) throw new Error("TzKT answered without an artwork's edition.");
    return artwork;
  });
  // An offer that ended between the two reads leaves its artwork with none.
  return lastOfferedFirst(artworks.filter((artwork) => artwork.offers.length + artwork.marketOffers.length > 0));
}

/** The same from what the site keeps, with no read of the chain: what the Collections page shows as it opens. */
export async function keptOfferedArtworks(db: Db): Promise<OfferedArtwork[]> {
  const docs = await db
    .collection("media")
    .find({ "nft.onchain.contract": TEZOS_CONTRACTS.collection, $or: [{ "nft.chain.facts.offers.0": { $exists: true } }, { "nft.marketOffers.0": { $exists: true } }] })
    .project(PICTURE_FIELDS)
    .toArray();
  const states = docs.flatMap((doc) => {
    const state = storedChainState(doc.nft?.onchain?.tokenId, doc.nft?.chain?.facts, doc.nft?.chain?.readAt);
    return state ? [{ doc, state }] : [];
  });
  const histories = await readKeptHistories(db, states.map(({ state }) => state.tokenId));
  const now = new Date();
  return lastOfferedFirst(
    states.flatMap(({ doc, state }) => {
      const title = libraryTitle(doc) ?? unnamedArtwork(state.tokenId);
      const artwork = offeredArtwork(doc, title, state, now, {
        owned: 0,
        history: histories.get(state.tokenId)?.history ?? [],
        marketOffers: highestFirst(marketOffersOf(doc)),
      });
      return artwork ? [artwork] : [];
    })
  );
}

/** How many offers still hold their makers' tez on each artwork, read fresh: what Close, Retire, Burn and Delete wait for. */
export async function offersHolding(tokenIds: number[]): Promise<Map<number, number>> {
  const open = await tzktOffersFor(tokenIds);
  return new Map([...open.entries()].map(([id, list]) => [id, list.length]));
}

/** After an offer operation on this artwork: its offers are read fresh next time. */
export function forgetOffers(tokenId: number) {
  kept.delete(tokenId);
}

/** For tests: forget what was kept. */
export function forgetAllOffers() {
  kept.clear();
}
