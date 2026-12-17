import { fulfillAskCall, type ContractCall } from "./contract-calls";
import { mutezToTez, royaltyShare } from "./mint-fields";
import { TEZOS_CONTRACTS } from "./tezos-contracts";

// A collector's listing of an artwork minted here, bought on the site through objkt's own marketplace contract
// (NFT3h — Hussain: "can't force collectors to sell on my site"). The listing is read from the contract's own
// `asks` big map, never trusted from a browser or objkt's indexer: what it sells, for how much, how many copies,
// and that it pays the artist's royalty to the payout contract. The site sends exactly the listed price per copy,
// for no more copies than the listing holds (simulated on Shadownet, 2026-12-14: objkt's contract refuses less, but
// accepts more tez and more copies than listed); objkt's fee and the royalty come out of the seller's share.

/** A listing the site can buy, as checked against the chain. */
export type ResaleAsk = {
  /** The ask's id in the marketplace's `asks` big map. */
  id: number;
  tokenId: number;
  seller: string;
  /** Per copy. */
  priceMutez: number;
  /** Copies that can be bought now: the listing's, within what the seller still holds. */
  editions: number;
};

/** An ask as the marketplace stores it (TzKT's JSON form), with only what the site reads. */
export type StoredAsk = {
  contract: string;
  tokenId: number;
  seller: string;
  priceMutez: number;
  editions: number;
  tez: boolean;
  /** Royalty and other shares, per 10,000 of the price, by address. */
  shares: Record<string, number>;
  /** An extra check a buyer must pass (objkt's conditions): the site doesn't buy such a listing. */
  conditional: boolean;
  start: string | null;
  expiry: string | null;
};

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : null);
const nat = (value: unknown) => (typeof value === "string" && /^\d{1,18}$/.test(value) ? Number(value) : null);
const time = (value: unknown) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null);

/** The ask's value from TzKT; null when it isn't in the marketplace's shape. */
export function storedAsk(value: unknown): StoredAsk | null {
  const source = record(value);
  const token = record(source?.token);
  const currency = record(source?.currency);
  const shareMap = record(source?.shares);
  const tokenId = nat(token?.token_id);
  const priceMutez = nat(source?.amount);
  const editions = nat(source?.editions);
  if (!source || typeof token?.address !== "string" || tokenId === null || priceMutez === null || editions === null) return null;
  if (typeof source.creator !== "string" || !currency || !shareMap) return null;
  const shares: Record<string, number> = {};
  for (const [address, raw] of Object.entries(shareMap)) {
    const share = nat(raw);
    if (share === null) return null;
    shares[address] = share;
  }
  return {
    contract: token.address,
    tokenId,
    seller: source.creator,
    priceMutez,
    editions,
    tez: "tez" in currency,
    shares,
    conditional: source.condition !== null && source.condition !== undefined,
    start: time(source.start_time),
    expiry: time(source.expiry_time),
  };
}

/**
 * Why the site won't buy this listing of `tokenId`, in a collector's words; null when it can. `royaltyPercent`:
 * the artwork's royalty, which the listing must pay the payout contract in full.
 */
export function askRefusal(ask: StoredAsk, tokenId: number, royaltyPercent: number, now: Date): string | null {
  if (ask.contract !== TEZOS_CONTRACTS.collection || ask.tokenId !== tokenId) return "This listing is for another artwork.";
  if (ask.editions < 1) return "This listing has sold.";
  if (!ask.tez || ask.conditional || ask.priceMutez < 1) return "This listing can only be bought on objkt.";
  if (ask.start && Date.parse(ask.start) > now.getTime()) return "This listing hasn't started yet.";
  if (ask.expiry && Date.parse(ask.expiry) <= now.getTime()) return "This listing has expired.";
  if ((ask.shares[TEZOS_CONTRACTS.payout] ?? 0) < Number(royaltyShare(royaltyPercent))) {
    return "This listing doesn't pay the artist's royalty.";
  }
  return null;
}

/** What the row showed, against the listing as the chain holds it now: a new price or fewer copies is said first. */
export function askChange(seen: { priceMutez: number }, quantity: number, now: ResaleAsk): string | null {
  if (now.priceMutez !== seen.priceMutez) return `The listing's price is now ${mutezToTez(now.priceMutez)} XTZ.`;
  if (quantity > now.editions) return now.editions === 1 ? "Only 1 copy is left in this listing." : `Only ${now.editions} copies are left in this listing.`;
  return null;
}

/** The purchase of `quantity` copies of the listing for `buyer`, at exactly the listed price each. */
export function resaleCall(ask: ResaleAsk, quantity: number, buyer: string): ContractCall {
  if (buyer === ask.seller) throw new Error("This is your own listing.");
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > ask.editions) throw new Error("That number of copies can't be bought.");
  return fulfillAskCall(ask.id, quantity, ask.priceMutez * quantity);
}
