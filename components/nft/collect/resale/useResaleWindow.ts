"use client";

import { useState } from "react";
import type { ResaleListing } from "@/lib/nft/history";
import type { ResaleAsk } from "@/lib/nft/resale";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { inFlight } from "../purchase-phase";
import type { PurchaseStore } from "../usePurchase";

export type ResaleWindowStore = ReturnType<typeof useResaleWindow>;

/**
 * The pop-up a collector's listing is bought in from the flipped card (Hussain, NFT2d Gate 2: its own pop-up, like the
 * cart, so the visitor sees what's going on). Opening it on an artwork whose last purchase has ended starts it fresh;
 * one still running is shown as it goes. Closing it leaves a running purchase going.
 */
export function useResaleWindow(purchase: PurchaseStore) {
  const [shown, setShown] = useState<{ id: string; listing: ResaleListing } | null>(null);
  return {
    shown,
    open(item: PublicNftItem, listing: ResaleListing) {
      if (!inFlight(purchase.phaseOf(item.id))) purchase.reset(item.id);
      setShown({ id: item.id, listing });
    },
    /** The listing as the chain holds it now (its price and copies), read when Buy was pressed. */
    follow(ask: ResaleAsk) {
      setShown((now) => (now && now.listing.ask === ask.id ? { ...now, listing: { ...now.listing, priceMutez: ask.priceMutez, editions: ask.editions } } : now));
    },
    close: () => setShown(null),
  };
}
