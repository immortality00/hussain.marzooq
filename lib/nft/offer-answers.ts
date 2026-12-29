import type { OfferedArtwork } from "@/lib/server/nft-offers";
import { acceptHeldCall, acceptMarketOfferCalls, acceptOfferCalls, type ContractCall } from "./contract-calls";
import type { ListedOffer, OfferCurrency } from "./market-offers";
import { mutezToTez } from "./mint-fields";
import { highestFirst, isExpired } from "./offers";

// Answering offers from the admin (Hussain, NFT3i Gate 2: "multi select offers to accept or reject in one go"): which
// copy each accepted offer takes, worked out before the wallet opens. Everything goes in one approval, all or nothing.
// An offer made on objkt (NFT3k) only ever takes a copy from the wallet holding it, never one the collection holds.

export type ChosenOffer = { artwork: OfferedArtwork; offer: ListedOffer };
/** Where the copy comes from: the collection's own (the admin accepts), or the connected wallet's. */
export type Acceptance = ChosenOffer & { way: "held" | "own" };
export type AcceptPlan = { ok: true; accepts: Acceptance[]; signer: string } | { ok: false; error: string };

/** The most offers answered in one approval: one operation group holds about 40, and the wallet has to stay readable. */
export const OFFERS_PER_ANSWER = 20;

const named = (artwork: OfferedArtwork) => `“${artwork.title}”`;

/** "5 tez", or "5 oXTZ" for an offer in objkt's wrapped tez. */
export const amountText = (mutez: number, currency: OfferCurrency) => `${mutezToTez(mutez)} ${currency === "oXTZ" ? "oXTZ" : "tez"}`;

/** Amounts added up, each currency on its own: "8 tez", "8 tez and 2 oXTZ". */
export function totalText(amounts: { mutez: number; currency: OfferCurrency }[]): string {
  const sum = (currency: OfferCurrency) => amounts.filter((entry) => entry.currency === currency).reduce((total, { mutez }) => total + mutez, 0);
  const parts = (["XTZ", "oXTZ"] as const).filter((currency) => sum(currency) > 0).map((currency) => amountText(sum(currency), currency));
  return parts.join(" and ") || amountText(0, "XTZ");
}

/** Each chosen offer with the copy it takes — the highest first, the collection's copies before the wallet's own — or
 * why they can't all be accepted. `me`: the connected wallet; `admin`: the one that accepts for the collection. */
export function planAccepts(chosen: ChosenOffer[], me: string | null, admin: string, now: Date): AcceptPlan {
  if (chosen.length > OFFERS_PER_ANSWER) return { ok: false, error: `Accept up to ${OFFERS_PER_ANSWER} offers at a time.` };
  const expired = chosen.find(({ offer }) => isExpired(offer, now));
  if (expired) return { ok: false, error: `The ${amountText(expired.offer.amountMutez, expired.offer.currency)} offer on ${named(expired.artwork)} has expired${expired.offer.on === "site" ? ": it can only be returned" : ""}.` };

  const accepts: Acceptance[] = [];
  for (const artwork of new Set(chosen.map((entry) => entry.artwork))) {
    const wanted = highestFirst(chosen.filter((entry) => entry.artwork === artwork).map((entry) => entry.offer));
    let held = artwork.held ?? Number.POSITIVE_INFINITY;
    let own = me ? artwork.owned : 0;
    // Copies these offers could take at all: held ones only his own contract's, the wallet's own only with a share known.
    const takes = (offer: ListedOffer) => (offer.on === "site" ? held : 0) + (offer.share ? own : 0);
    const copies = Math.max(...wanted.map(takes));
    for (const offer of wanted) {
      if (offer.on === "site" && held > 0) {
        held -= 1;
        accepts.push({ artwork, offer, way: "held" });
      } else if (own > 0 && offer.share && offer.maker !== me) {
        own -= 1;
        accepts.push({ artwork, offer, way: "own" });
      } else if (offer.on === "objkt" && artwork.owned === 0) {
        return { ok: false, error: `Only a wallet holding ${named(artwork)} can accept an offer made on objkt.` };
      } else if (copies === 0) {
        return { ok: false, error: `Only a collector holding ${named(artwork)} can accept an offer on it.` };
      } else {
        return { ok: false, error: `${named(artwork)} has ${copies === 1 ? "1 copy" : `${copies} copies`} left for ${wanted.length} offers.` };
      }
    }
  }
  const needsAdmin = accepts.some((entry) => entry.way === "held");
  if (needsAdmin && me !== admin && accepts.some((entry) => entry.way === "own")) {
    return { ok: false, error: "Some of these take the collection's copies and some your own: accept them separately." };
  }
  return { ok: true, accepts, signer: needsAdmin || !me ? admin : me };
}

/** Whether one offer can be accepted from here, and from which copy; null when only its holder can, or it expired. */
export function wayToAccept(chosen: ChosenOffer, me: string | null, admin: string, now: Date): Acceptance["way"] | null {
  const plan = planAccepts([chosen], me, admin, now);
  return plan.ok ? (plan.accepts[0]?.way ?? null) : null;
}

export const acceptCalls = (accepts: Acceptance[], me: string): ContractCall[] =>
  accepts.flatMap(({ artwork, offer, way }) =>
    way === "held" ? [acceptHeldCall(offer.id)] : (offer.on === "objkt" ? acceptMarketOfferCalls : acceptOfferCalls)(me, artwork.tokenId, offer.id)
  );

/** What the connected wallet receives for its own copies, the royalty, and objkt's fee, each in words ("4.25 oXTZ"; the
 * fee null with none); null when no copy of its own goes. */
export function ownShare(accepts: Acceptance[]): { received: string; royalty: string; fee: string | null } | null {
  const own = accepts.flatMap(({ offer, way }) => (way === "own" && offer.share ? [{ ...offer.share, currency: offer.currency }] : []));
  if (!own.length) return null;
  const fee = own.some((share) => share.feeMutez > 0);
  return {
    received: totalText(own.map(({ restMutez, currency }) => ({ mutez: restMutez, currency }))),
    royalty: totalText(own.map(({ royaltyMutez, currency }) => ({ mutez: royaltyMutez, currency }))),
    fee: fee ? totalText(own.map(({ feeMutez, currency }) => ({ mutez: feeMutez, currency }))) : null,
  };
}

/** “Muse” 5 tez, “Dune” 3 oXTZ. */
export const offersInWords = (chosen: ChosenOffer[]) =>
  chosen.map(({ artwork, offer }) => `${named(artwork)} ${amountText(offer.amountMutez, offer.currency)}`).join(", ");
