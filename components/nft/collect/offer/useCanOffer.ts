"use client";

import { useNow } from "@/hooks/useNow";
import { offersClosed } from "@/lib/nft/offers";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect, useOwnership } from "../CollectProvider";

/**
 * Whether an offer can be made on this artwork now, listed or not — the one rule for the window and the flipped card:
 * collected here, sales not paused, a copy that can still change hands, and not for the wallet holding the only one.
 */
export function useCanOffer(item: PublicNftItem): boolean {
  const collect = useCollect();
  const { owned, single } = useOwnership(item);
  const now = useNow();
  const token = item.token;
  if (!collect || now === null || !token?.collectHere || !token.facts || token.facts.salesPaused) return false;
  return !offersClosed(token.facts.edition, token.burned ?? 0, new Date(now)) && !(single && owned > 0);
}
