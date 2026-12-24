"use client";

import { buttonClasses } from "@/components/shared/Button";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "../CollectProvider";

/**
 * The flipped card's Make an offer (Hussain, NFT3i Gate 2), on every artwork that can take one, listed or not: it opens
 * the offer's own pop-up (OfferWindow). Out of the Tab order like the face's other actions (the window is the keyboard's
 * way).
 */
export function CardOfferButton({ item }: { item: PublicNftItem }) {
  const collect = useCollect();
  if (!collect) return null;
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={collect.busy}
      onClick={(event) => {
        event.stopPropagation();
        collect.offer.open(item);
      }}
      className={buttonClasses("ghost", "w-full justify-center px-3 disabled:opacity-60", true)}
    >
      Make an offer
    </button>
  );
}
