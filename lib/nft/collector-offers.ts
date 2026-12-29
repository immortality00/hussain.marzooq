import type { PublicNftItem } from "@/lib/server/public-nfts";
import { acceptableOffers, listedOffers, siteOffer, type ListedOffer } from "./market-offers";
import { isExpired } from "./offers";

// The offers that concern a connected collector, across every artwork on the NFT page (Hussain, NFT3i Gate 2: "there is
// no option for them to see any offer unless the open the same nft page again"), from the facts the page already has:
// those on Hussain's own offers contract, and those made on objkt (NFT3k).

export type OfferOn = { item: PublicNftItem; offer: ListedOffer };
export type CollectorOffers = {
  /** Offers this wallet made here, still holding its tez: open, or expired and waiting to be taken back. (One it made on
   * objkt is taken back there.) */
  made: OfferOn[];
  /** Offers it can accept, on artworks it holds, the one that pays it most first. */
  received: OfferOn[];
};

/** Every offer on an artwork, of both kinds, highest first. */
export const offersOn = ({ token }: PublicNftItem): ListedOffer[] =>
  token ? listedOffers(token.facts?.offers ?? [], token.facts?.offersRoyalty ?? null, token.marketOffers ?? []) : [];

export function collectorOffers(items: PublicNftItem[], wallet: string | null, owned: Record<string, number> | null, now: Date): CollectorOffers {
  if (!wallet) return { made: [], received: [] };
  const here = items.filter((item) => item.token?.collectHere);
  return {
    made: here
      .flatMap((item) => (item.token?.facts?.offers ?? []).filter((offer) => offer.maker === wallet).map((offer) => ({ item, offer: siteOffer(offer, null) })))
      .sort((a, b) => b.offer.id - a.offer.id),
    received: here
      .filter((item) => (owned?.[String(item.token!.tokenId)] ?? 0) > 0)
      .flatMap((item) =>
        acceptableOffers(offersOn(item), wallet, { salesPaused: item.token?.facts?.salesPaused !== false }, now).map((offer) => ({ item, offer }))
      )
      .sort((a, b) => b.offer.share!.restMutez - a.offer.share!.restMutez),
  };
}

/** The highest offer open on an artwork now; null when there is none. */
export function topOffer(item: PublicNftItem, now: Date): ListedOffer | null {
  return offersOn(item).find((offer) => !isExpired(offer, now)) ?? null;
}
