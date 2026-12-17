"use client";

import { buttonClasses } from "@/components/shared/Button";
import type { ResaleListing } from "@/lib/nft/history";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "../CollectProvider";

/** The cheapest collector's listing the site can buy (objkt's marketplace, in tez), never the connected wallet's own. */
export function cardOffer(item: PublicNftItem, collector: string | null): ResaleListing | null {
  if (!item.token?.collectHere) return null;
  return item.token.resale?.offers.find((listing) => listing.ask !== undefined && listing.seller !== collector) ?? null;
}

/**
 * The flipped card's Buy once the artist's own sale is over and a collector lists a copy (Hussain, NFT2d Gate 2):
 * it opens the listing's own pop-up, shaped like the cart, where the purchase runs with every step in view
 * (ResaleWindow) — the window opening on its purchase left the visitor unsure where to look. Out of the Tab order
 * like the face's other actions (the window is the keyboard's way).
 */
export function CardResaleBuy({ item, listing }: { item: PublicNftItem; listing: ResaleListing }) {
  const collect = useCollect();
  if (!collect) return null;
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={collect.busy}
      onClick={(event) => {
        event.stopPropagation();
        collect.resale.open(item, listing);
      }}
      className={buttonClasses("solid", "w-full justify-center disabled:opacity-60", true)}
    >
      Buy
    </button>
  );
}
