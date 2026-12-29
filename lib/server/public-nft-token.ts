import type { Document } from "mongodb";
import { RESALE_OFFERS, type ResaleListing, type ResaleSummary } from "@/lib/nft/history";
import { ipfsGatewayUrl } from "@/lib/nft/ipfs-cid";
import { licenceNameOf } from "@/lib/nft/licences";
import { FREE_MUTEZ } from "@/lib/nft/mint-fields";
import { explorerTokenUrl, explorerUrl, NETWORK_LABEL, objktTokenUrl, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import {
  chainFactsOf,
  priceShown,
  tokenStatus,
  TOKEN_STATUS_LABEL,
  type ChainFacts,
  type TokenChainState,
  type TokenStatus,
} from "@/lib/nft/token-state";
import { keptMarketOffers, type MarketOffer } from "@/lib/nft/market-offers";
import { mintingOpen } from "@/lib/server/nft-collection";

// What a collector sees of an artwork minted from this site: its token on the chain, read from what the site
// stored when the chain confirmed it. Only for artworks of the site's own collection; null for any other NFT, one
// from an earlier or a test collection included: its token number means another artwork here, so it must never show
// this collection's price or a Buy button.

export type PublicNftToken = {
  network: string;
  contract: string;
  contractUrl: string;
  tokenId: number;
  tokenUrl: string;
  objktUrl: string;
  metadataUrl: string | null;
  licenceName: string | null;
  licenceUrl: string | null;
  royaltyPercent: number | null;
  commercialRights: "offered" | "sold" | null;
  free: boolean;
  state: TokenStatus | null;
  history: { text: string; url: string | null }[];
  /** Buying it on this site is open: on mainnet, or on the test setup — never test tokens on hussain.art. */
  collectHere: boolean;
  /** The chain facts the page rendered with: the Buy panel works its state out from them at its own time. */
  facts: ChainFacts | null;
  /** When those facts were read. */
  readAt: string | null;
  /** The listing's price per copy, exact, while it can be collected at it; null otherwise. */
  priceMutez: number | null;
  /** Collectors holding a copy, as last read (never the collection holding unsold copies). */
  holders: number | null;
  /** Copies burned by their collectors, as last read (the edition still counts them as collected). */
  burned: number;
  /** Collectors' resale listings as last read (the cheapest price, how many, the cheapest few): shown on the card
   * when the artist's own sale is closed, and offered at once in the window until it has read them live. */
  resale: ResaleSummary | null;
  /** Collectors' offers on it made on objkt (NFT3k), as last read; his own offers contract's are in `facts`. */
  marketOffers: MarketOffer[];
};

const whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const SELLER = /^(tz[1-4]|KT1)[1-9A-HJ-NP-Za-km-z]{33}$/;

/** The stored cheapest listings, each kept only when whole (a summary stored before they were kept has none). */
function offersOf(value: unknown): ResaleListing[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): ResaleListing[] => {
    const { seller, priceMutez, editions, marketplace, ask } = record(entry);
    if (typeof seller !== "string" || !SELLER.test(seller) || !whole(priceMutez) || !whole(editions)) return [];
    if (typeof marketplace !== "string" || !marketplace || marketplace.length > 40) return [];
    const askId = typeof ask === "number" && Number.isSafeInteger(ask) && ask >= 0 ? ask : undefined;
    return [{ seller, priceMutez, editions, marketplace, ...(askId === undefined ? {} : { ask: askId }) }];
  });
}

function resaleOf(value: unknown): ResaleSummary | null {
  const { lowestMutez, listings, editions, offers } = record(value);
  return whole(lowestMutez) && whole(listings) && whole(editions)
    ? { lowestMutez, listings, editions, offers: offersOf(offers).slice(0, RESALE_OFFERS) }
    : null;
}

const STATES = Object.keys(TOKEN_STATUS_LABEL) as TokenStatus[];
const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

function historyOf(value: unknown): PublicNftToken["history"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const { text, uri } = record(entry);
    if (typeof text !== "string" || !text.trim()) return [];
    const url = typeof uri === "string" ? (uri.startsWith("https://") ? uri : ipfsGatewayUrl(uri)) : null;
    return [{ text, url }];
  });
}

/**
 * `live` is the token's chain state as stored, read back for this render (its status is worked out at `now`,
 * so a listing that starts or ends later turns by itself); without it, the stored status is used.
 */
export function publicNftToken(doc: Document, live?: { chain: TokenChainState; now: Date } | null): PublicNftToken | null {
  const nft = record(doc.nft);
  const onchain = record(nft.onchain);
  const chain = record(nft.chain);
  const mint = record(doc.mint);
  const tokenId = onchain.tokenId;
  if (typeof tokenId !== "number" || !Number.isInteger(tokenId) || onchain.contract !== TEZOS_CONTRACTS.collection) return null;

  const licenceUrl = ipfsGatewayUrl(mint.licenceUri);
  const state = live ? tokenStatus(live.chain, live.now) : STATES.includes(chain.state as TokenStatus) ? (chain.state as TokenStatus) : null;
  const sale = live?.chain.sale ?? null;
  return {
    network: `Tezos · ${NETWORK_LABEL[TEZOS_CONTRACTS.network]}`,
    contract: TEZOS_CONTRACTS.collection,
    contractUrl: explorerUrl(TEZOS_CONTRACTS.collection),
    tokenId,
    tokenUrl: explorerTokenUrl(tokenId),
    objktUrl: objktTokenUrl(tokenId),
    metadataUrl: ipfsGatewayUrl(onchain.metadataUri),
    licenceName: licenceUrl && typeof mint.licenceVersion === "string" ? licenceNameOf(mint.licenceVersion) : null,
    licenceUrl,
    royaltyPercent: typeof mint.royaltyPercent === "number" ? mint.royaltyPercent : null,
    commercialRights: typeof mint.commercialFloorMutez === "number" ? (chain.commercial === true ? "sold" : "offered") : null,
    free: mint.free === true || mint.floorMutez === FREE_MUTEZ,
    state,
    history: historyOf(nft.history),
    collectHere: mintingOpen(),
    facts: live ? chainFactsOf(live.chain) : null,
    readAt: live ? live.chain.readAt : null,
    priceMutez: sale && state && priceShown(state) ? sale.priceMutez : null,
    holders: typeof chain.holders === "number" && Number.isSafeInteger(chain.holders) && chain.holders >= 0 ? chain.holders : null,
    burned: typeof chain.burned === "number" && Number.isSafeInteger(chain.burned) && chain.burned > 0 ? chain.burned : 0,
    resale: resaleOf(nft.resale),
    marketOffers: keptMarketOffers(nft.marketOffers),
  };
}
