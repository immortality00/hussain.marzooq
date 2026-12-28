"use client";

import { useNow } from "@/hooks/useNow";
import { cartRoom } from "@/lib/nft/cart";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "../CollectProvider";
import { boughtIn, itemTerms } from "../terms";

/** Adding a copy of an artwork to the cart from its card: its line there, how many more fit, and the add itself. */
export function useAddCopy(item: PublicNftItem) {
  const now = useNow();
  const collect = useCollect();
  if (!collect) return null;

  const { cart, busy } = collect;
  const line = cart.lines.find((entry) => entry.id === item.id);
  const terms = now === null ? null : itemTerms(item, now, boughtIn(collect.collector.bought, item));
  const room = terms ? cartRoom(line, terms.maxQuantity) : line ? 0 : 1;
  return {
    cart,
    busy,
    line,
    single: item.token?.facts?.edition?.cap === 1,
    disabled: busy || room === 0,
    add: () => cart.add({ id: item.id, quantity: (line?.quantity ?? 0) + 1, commercial: line?.commercial ?? false }),
  };
}
