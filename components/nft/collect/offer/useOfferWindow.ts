"use client";

import { useState } from "react";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { MoveStore } from "../useMoveStore";

export type OfferWindowStore = ReturnType<typeof useOfferWindow>;

/**
 * The pop-up an offer is made in from the flipped card, like the cart's and the collector's listing's. Opening it on an
 * artwork whose last send, burn or offer has ended starts it fresh; one still running is shown as it goes, and closing
 * the pop-up leaves it going.
 */
export function useOfferWindow(moves: MoveStore) {
  const [shown, setShown] = useState<string | null>(null);
  return {
    shown,
    open(item: PublicNftItem) {
      if (moves.phaseOf(item.id).kind !== "busy") moves.reset(item.id);
      setShown(item.id);
    },
    close: () => setShown(null),
  };
}
