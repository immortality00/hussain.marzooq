import { royaltyShare } from "./mint-fields";
import { isExpired, holderShare, type OpenOffer } from "./offers";
import { TEZOS_CONTRACTS } from "./tezos-contracts";

// Offers collectors make on objkt for an artwork minted here (NFT3k — Hussain: "why offers from objkt don't show in my
// site ?"). Each lives in the `offers` big map of objkt's marketplace contract, never on Hussain's own offers contract:
// the two number their offers separately (both can have an offer 119), and Close, Retire, Burn and Delete never wait for
// objkt's. Only a wallet holding a copy can accept one. objkt pays the holder, its fee and the artist's royalty.

/** What an offer pays in: tez, held by the marketplace since it was made, or objkt's wrapped tez (worth the same), which
 * stays in its maker's wallet until the offer is accepted. */
export type OfferCurrency = "XTZ" | "oXTZ";

/** An offer the site shows, as checked against the chain. Shares are per 10,000 of the amount. */
export type MarketOffer = {
  id: number;
  maker: string;
  amountMutez: number;
  currency: OfferCurrency;
  /** Null: it stands until its maker cancels it. */
  expiry: string | null;
  royalty: number;
  fee: number;
};

/** An offer as the marketplace stores it (TzKT's JSON form), with only what the site reads. */
export type StoredMarketOffer = {
  id: number;
  contract: string;
  /** Null: for any artwork of the collection. */
  tokenId: number | null;
  maker: string;
  amountMutez: number;
  /** Null: another token, which the site can't value. */
  currency: OfferCurrency | null;
  shares: Record<string, number>;
  fee: number;
  /** An extra check, a reserved seller, or a referrer's cut: the site leaves such an offer to objkt. */
  special: boolean;
  expiry: string | null;
};

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : null);
const nat = (value: unknown) => (typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : null);
const absent = (value: unknown) => value === null || value === undefined;

function currencyOf(value: unknown): OfferCurrency | null {
  const source = record(value);
  if (!source) return null;
  if ("tez" in source) return "XTZ";
  return source.fa12 === TEZOS_CONTRACTS.wrappedTez ? "oXTZ" : null;
}

/** An entry of the marketplace's `offers` big map (key: the offer's id); null when it isn't in its shape. */
export function storedMarketOffer(key: unknown, value: unknown): StoredMarketOffer | null {
  const id = nat(key);
  const source = record(value);
  const token = record(source?.token);
  const shareMap = record(source?.shares);
  const amountMutez = nat(source?.amount);
  const fee = nat(source?.platform_fee);
  if (id === null || !source || !shareMap || amountMutez === null || fee === null) return null;
  if (typeof token?.address !== "string" || typeof source.creator !== "string") return null;
  const tokenId = absent(token.token_id) ? null : nat(token.token_id);
  if (tokenId === null && !absent(token.token_id)) return null;
  const expiry = absent(source.expiry_time) ? null : source.expiry_time;
  if (expiry !== null && (typeof expiry !== "string" || Number.isNaN(Date.parse(expiry)))) return null;
  const shares: Record<string, number> = {};
  for (const [address, raw] of Object.entries(shareMap)) {
    const share = nat(raw);
    if (share === null) return null;
    shares[address] = share;
  }
  return {
    id,
    contract: token.address,
    tokenId,
    maker: source.creator,
    amountMutez,
    currency: currencyOf(source.currency),
    shares,
    fee,
    special: !absent(source.condition) || !absent(source.target) || Object.keys(record(source.referrers) ?? {}).length > 0,
    expiry,
  };
}

const ONLY_ON_OBJKT = "This offer can only be accepted on objkt.";

/**
 * Why the site won't take this offer for `tokenId`, in a holder's words; null when it can. `royaltyBps`: the artwork's
 * royalty, which the offer must pay the payout contract in full. `floorMutez`: the artwork's absolute minimum, under
 * which an offer isn't shown (his own offers contract refuses those too).
 */
export function marketOfferRefusal(
  offer: StoredMarketOffer,
  artwork: { tokenId: number; royaltyBps: number; floorMutez: number },
  now: Date
): string | null {
  if (offer.contract !== TEZOS_CONTRACTS.collection || offer.tokenId !== artwork.tokenId) return "This offer is for another artwork.";
  if (isExpired(offer, now)) return "This offer has expired.";
  const { [TEZOS_CONTRACTS.payout]: royalty = 0, ...others } = offer.shares;
  // A share for anyone else would come out of what the holder is told they receive.
  if (!offer.currency || offer.special || Object.values(others).some((share) => share > 0)) return ONLY_ON_OBJKT;
  if (royalty + offer.fee >= 10_000) return ONLY_ON_OBJKT;
  if (royalty < artwork.royaltyBps) return "This offer doesn't pay the artist's royalty.";
  if (offer.amountMutez < Math.max(1, artwork.floorMutez)) return "This offer is below the artwork's lowest price.";
  return null;
}

/** The offer as the site keeps it; only for one `marketOfferRefusal` lets through. */
export const marketOfferOf = (offer: StoredMarketOffer): MarketOffer => ({
  id: offer.id,
  maker: offer.maker,
  amountMutez: offer.amountMutez,
  currency: offer.currency ?? "XTZ",
  expiry: offer.expiry,
  royalty: offer.shares[TEZOS_CONTRACTS.payout] ?? 0,
  fee: offer.fee,
});

/** An artwork's royalty (percent) as the shares above count it. */
export const royaltyBpsOf = (percent: unknown) => (typeof percent === "number" ? Number(royaltyShare(percent)) : 0);

const whole = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** The offers kept with an item (`nft.marketOffers`), each only when whole. */
export function keptMarketOffers(value: unknown): MarketOffer[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): MarketOffer[] => {
    const { id, maker, amountMutez, currency, expiry, royalty, fee } = record(entry) ?? {};
    if (!whole(id) || !whole(amountMutez) || !whole(royalty) || !whole(fee) || typeof maker !== "string") return [];
    if (currency !== "XTZ" && currency !== "oXTZ") return [];
    if (expiry !== null && (typeof expiry !== "string" || Number.isNaN(Date.parse(expiry)))) return [];
    return [{ id, maker, amountMutez, currency, expiry, royalty, fee }];
  });
}

/** Who gets what when a holder accepts: each share cut down to the whole mutez, the holder the rest. */
export type OfferShare = { restMutez: number; royaltyMutez: number; feeMutez: number };

/** An offer of either kind, as the lists show them side by side. */
export type ListedOffer = {
  /** Its own among both kinds ("site:4", "objkt:119"). */
  key: string;
  on: "site" | "objkt";
  id: number;
  maker: string;
  amountMutez: number;
  currency: OfferCurrency;
  expiry: string | null;
  /** What a holder accepting it receives; null when none can (no royalty recorded for his own offers). */
  share: OfferShare | null;
};

export function siteOffer(offer: OpenOffer, royaltyBps: number | null): ListedOffer {
  const share = royaltyBps === null ? null : { ...holderShare(offer.amountMutez, royaltyBps), feeMutez: 0 };
  return { key: `site:${offer.id}`, on: "site", currency: "XTZ", ...offer, share };
}

export function objktOffer({ royalty, fee, ...offer }: MarketOffer): ListedOffer {
  const royaltyMutez = Math.floor((offer.amountMutez * royalty) / 10_000);
  const feeMutez = Math.floor((offer.amountMutez * fee) / 10_000);
  return { key: `objkt:${offer.id}`, on: "objkt", ...offer, share: { restMutez: offer.amountMutez - royaltyMutez - feeMutez, royaltyMutez, feeMutez } };
}

/** An artwork's offers of both kinds, highest first (1 oXTZ is worth 1 tez), his own first among equals. */
export function listedOffers(offers: OpenOffer[], royaltyBps: number | null, market: MarketOffer[]): ListedOffer[] {
  return [...offers.map((offer) => siteOffer(offer, royaltyBps)), ...market.map(objktOffer)].sort(
    (a, b) => b.amountMutez - a.amountMutez || Number(a.on === "objkt") - Number(b.on === "objkt") || a.id - b.id
  );
}

/** The offers a holder could accept now, the one that pays them most first: objkt's fee makes that differ from the highest. */
export function acceptableOffers(offers: ListedOffer[], holder: string, { salesPaused }: { salesPaused: boolean }, now: Date): ListedOffer[] {
  return offers
    .filter((offer) => offer.share && offer.maker !== holder && !isExpired(offer, now) && !(offer.on === "site" && salesPaused))
    .sort((a, b) => b.share!.restMutez - a.share!.restMutez);
}
