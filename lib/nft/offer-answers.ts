import type { OfferedArtwork } from "@/lib/server/nft-offers";
import { acceptHeldCall, acceptOfferCalls, type ContractCall } from "./contract-calls";
import { mutezToTez } from "./mint-fields";
import { holderShare, highestFirst, isExpired, type OpenOffer } from "./offers";

// Answering offers from the admin (Hussain, NFT3i Gate 2: "multi select offers to accept or reject in one go"): which
// copy each accepted offer takes, worked out before the wallet opens. Everything goes in one approval, all or nothing.

export type ChosenOffer = { artwork: OfferedArtwork; offer: OpenOffer };
/** Where the copy comes from: the collection's own (the admin accepts), or the connected wallet's. */
export type Acceptance = ChosenOffer & { way: "held" | "own" };
export type AcceptPlan = { ok: true; accepts: Acceptance[]; signer: string } | { ok: false; error: string };

/** The most offers answered in one approval: one operation group holds about 40, and the wallet has to stay readable. */
export const OFFERS_PER_ANSWER = 20;

const named = (artwork: OfferedArtwork) => `“${artwork.title}”`;
export const totalMutez = (chosen: ChosenOffer[]) => chosen.reduce((sum, { offer }) => sum + offer.amountMutez, 0);

/** Each chosen offer with the copy it takes — the highest first, the collection's copies before the wallet's own — or
 * why they can't all be accepted. `me`: the connected wallet; `admin`: the one that accepts for the collection. */
export function planAccepts(chosen: ChosenOffer[], me: string | null, admin: string, now: Date): AcceptPlan {
  if (chosen.length > OFFERS_PER_ANSWER) return { ok: false, error: `Accept up to ${OFFERS_PER_ANSWER} offers at a time.` };
  const expired = chosen.find(({ offer }) => isExpired(offer, now));
  if (expired) return { ok: false, error: `The ${mutezToTez(expired.offer.amountMutez)} tez offer on ${named(expired.artwork)} has expired: it can only be returned.` };

  const accepts: Acceptance[] = [];
  for (const artwork of new Set(chosen.map((entry) => entry.artwork))) {
    const wanted = highestFirst(chosen.filter((entry) => entry.artwork === artwork).map((entry) => entry.offer));
    let held = artwork.held ?? Number.POSITIVE_INFINITY;
    let own = me && artwork.royalty !== null ? artwork.owned : 0;
    const copies = held + own;
    for (const offer of wanted) {
      if (held > 0) {
        held -= 1;
        accepts.push({ artwork, offer, way: "held" });
      } else if (own > 0 && offer.maker !== me) {
        own -= 1;
        accepts.push({ artwork, offer, way: "own" });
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
  accepts.flatMap(({ artwork, offer, way }) => (way === "held" ? [acceptHeldCall(offer.id)] : acceptOfferCalls(me, artwork.tokenId, offer.id)));

/** What the connected wallet receives for its own copies, and the royalty to the payout wallet; null with none. */
export function ownShare(accepts: Acceptance[]): { restMutez: number; royaltyMutez: number } | null {
  const own = accepts.filter((entry) => entry.way === "own");
  if (!own.length) return null;
  return own.reduce(
    (sum, { artwork, offer }) => {
      const share = holderShare(offer.amountMutez, artwork.royalty ?? 0);
      return { restMutez: sum.restMutez + share.restMutez, royaltyMutez: sum.royaltyMutez + share.royaltyMutez };
    },
    { restMutez: 0, royaltyMutez: 0 }
  );
}

/** “Muse” 5 tez, “Dune” 3 tez. */
export const offersInWords = (chosen: ChosenOffer[]) => chosen.map(({ artwork, offer }) => `${named(artwork)} ${mutezToTez(offer.amountMutez)} tez`).join(", ");
