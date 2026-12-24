import { buildHistory, type HistoryRow, type ResaleListing } from "@/lib/nft/history";
import { textToHex } from "@/lib/nft/ipfs-cid";
import type { OpenOffer } from "@/lib/nft/offers";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { objktMarketEvents } from "./objkt";
import { forgetAllOffers, forgetOffers, readArtworkOffers } from "./nft-offers";
import { resaleListings } from "./nft-resale";
import { tzktAppliedCalls, tzktOfferEvents, tzktTokenTransfers, tzktWalletBought, tzktWalletTokens } from "./tzkt";

// What the NFT window reads when it opens an artwork minted here: its history, the resale listings of it and the
// offers on it (NFT3i).
// Every chain fact comes from TzKT; the marketplace side from objkt's indexer, which a failure there leaves out
// (the chain's history still shows). Kept 30 s per server instance, so a busy page asks the chain once.

export type ArtworkActivity = {
  history: HistoryRow[];
  resale: ResaleListing[];
  /** Offers still holding tez on the offers contract, newest first. */
  offers: OpenOffer[];
  /** The royalty a holder accepting an offer pays, in basis points; null when none is recorded. */
  offersRoyalty: number | null;
  /** False when objkt didn't answer, so its rows are missing: that history is shown, never kept. */
  complete: boolean;
};

const FRESH_MS = 30_000;
const kept = new Map<number, { at: number; activity: ArtworkActivity }>();

export async function artworkActivity(onchain: { tokenId: number; metadataUri: string }): Promise<ArtworkActivity> {
  const cached = kept.get(onchain.tokenId);
  if (cached && Date.now() - cached.at < FRESH_MS) return cached.activity;

  const { sale, collection, creator } = TEZOS_CONTRACTS;
  const id = String(onchain.tokenId);
  const [records, plain, registered, purchases, ended, transfers, market, listings, offerEvents, offers] = await Promise.all([
    tzktAppliedCalls({ target: sale, "parameter.token_id": id }),
    // The sale's calls that take the token id alone.
    tzktAppliedCalls({ target: sale, "entrypoint.in": "remove_sale,remove_commercial_price,buy_commercial_rights", parameter: id }),
    tzktAppliedCalls({ target: collection, entrypoint: "register", "parameter.metadata_uri": textToHex(onchain.metadataUri) }),
    tzktAppliedCalls({ target: collection, entrypoint: "buy", "parameter.token_id": id }),
    tzktAppliedCalls({ target: collection, "entrypoint.in": "retire,close", parameter: id }),
    tzktTokenTransfers(collection, onchain.tokenId),
    objktMarketEvents(onchain.tokenId).catch(() => null),
    resaleListings(onchain.tokenId).catch((): ResaleListing[] => []),
    tzktOfferEvents(onchain.tokenId),
    readArtworkOffers(onchain.tokenId),
  ]);
  const activity: ArtworkActivity = {
    history: buildHistory({
      collectionAddress: collection,
      sale: [...records, ...plain],
      collection: [...registered, ...purchases, ...ended],
      transfers,
      market: market ?? [],
      offers: offerEvents,
      creator,
    }),
    resale: listings,
    offers: offers.offers,
    offersRoyalty: offers.royalty,
    complete: market !== null,
  };
  kept.set(onchain.tokenId, { at: Date.now(), activity });
  return activity;
}

/**
 * A wallet and the artworks minted here, by token id: the copies it holds ("You own …"), and the copies it has
 * bought, which the sale contract counts for its limit per wallet (what it holds, sends or receives changes nothing
 * there). Kept 10 s per wallet.
 */
export type WalletHoldings = { owned: Record<string, number>; bought: Record<string, number> };

const keptHoldings = new Map<string, { at: number; holdings: WalletHoldings }>();

export async function walletHoldings(address: string): Promise<WalletHoldings> {
  const cached = keptHoldings.get(address);
  if (cached && Date.now() - cached.at < 10_000) return cached.holdings;
  const [owned, bought] = await Promise.all([tzktWalletTokens(address, TEZOS_CONTRACTS.collection), tzktWalletBought(address)]);
  const holdings = { owned: Object.fromEntries(owned), bought: Object.fromEntries(bought) };
  if (keptHoldings.size > 500) keptHoldings.clear();
  keptHoldings.set(address, { at: Date.now(), holdings });
  return holdings;
}

/** After an operation on this artwork: its history and those wallets' copies are read fresh next time. */
export function forgetAfterOperation(tokenId: number, wallets: string[]) {
  kept.delete(tokenId);
  forgetOffers(tokenId);
  for (const wallet of wallets) keptHoldings.delete(wallet);
}

/** For tests: forget what was kept. */
export function forgetActivity() {
  kept.clear();
  keptHoldings.clear();
  forgetAllOffers();
}
