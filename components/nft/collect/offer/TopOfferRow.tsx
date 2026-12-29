"use client";

import { useNow } from "@/hooks/useNow";
import { topOffer } from "@/lib/nft/collector-offers";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { TezPrice } from "../TezPrice";

/** On the flipped card, under its price: the highest offer open on the artwork, for anyone to see without opening it. */
export function TopOfferRow({ item }: { item: PublicNftItem }) {
  const now = useNow();
  const offer = now === null ? null : topOffer(item, new Date(now));
  if (!offer) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-3.5">
      <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/50">Highest offer</dt>
      <dd className="text-right font-semibold">
        <TezPrice mutez={offer.amountMutez} currency={offer.currency} />
        {offer.on === "objkt" ? <span className="font-normal text-white/60"> on objkt</span> : null}
      </dd>
    </div>
  );
}
