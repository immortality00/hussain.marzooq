import type { PublicNftItem } from "@/lib/server/public-nfts";
import { highestFirst, isExpired, type OpenOffer } from "./offers";

// The offers that concern a connected collector, across every artwork on the NFT page (Hussain, NFT3i Gate 2: "there is
// no option for them to see any offer unless the open the same nft page again"), from the facts the page already has.

export type OfferOn = { item: PublicNftItem; offer: OpenOffer };
export type CollectorOffers = {
  /** Offers this wallet made, still holding its tez: open, or expired and waiting to be taken back. */
  made: OfferOn[];
  /** Offers it can accept, on artworks it holds: open, not its own, with a royalty recorded. */
  received: OfferOn[];
};

const offersOn = (item: PublicNftItem) => item.token?.facts?.offers ?? [];

export function collectorOffers(items: PublicNftItem[], wallet: string | null, owned: Record<string, number> | null, now: Date): CollectorOffers {
  if (!wallet) return { made: [], received: [] };
  const all = items.filter((item) => item.token?.collectHere).flatMap((item) => offersOn(item).map((offer) => ({ item, offer })));
  return {
    made: all.filter(({ offer }) => offer.maker === wallet).sort((a, b) => b.offer.id - a.offer.id),
    received: all
      .filter(
        ({ item, offer }) =>
          offer.maker !== wallet &&
          !isExpired(offer, now) &&
          item.token?.facts?.salesPaused === false &&
          item.token.facts.offersRoyalty != null &&
          (owned?.[String(item.token.tokenId)] ?? 0) > 0
      )
      .sort((a, b) => b.offer.amountMutez - a.offer.amountMutez || a.offer.id - b.offer.id),
  };
}

/** The highest offer open on an artwork now; null when there is none. */
export function topOffer(item: PublicNftItem, now: Date): OpenOffer | null {
  return highestFirst(offersOn(item).filter((offer) => !isExpired(offer, now)))[0] ?? null;
}
