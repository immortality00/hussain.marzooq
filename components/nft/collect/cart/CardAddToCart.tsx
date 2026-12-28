"use client";

import { Plus, ShoppingBag } from "lucide-react";
import { RollingNumber } from "@/components/shared/RollingNumber";
import { inCartText } from "@/lib/nft/cart";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useAddCopy } from "./useAddCopy";

/**
 * On a touch screen the card never flips to its buttons, so its top corner adds a copy to the cart without opening it
 * (Hussain, on his iPhone); the count on the bag is what the cart holds of it. It sits beside the card's own button, not
 * inside it, so a screen reader finds both.
 */
export function CardAddToCart({ item }: { item: PublicNftItem }) {
  const copy = useAddCopy(item);
  if (!copy) return null;
  const { line } = copy;
  return (
    <div className="absolute top-4 right-4 hidden no-flip:block">
      <button
        type="button"
        disabled={copy.disabled}
        onClick={copy.add}
        aria-label={`Add ${item.title} to the cart`}
        className="hm-press grid size-11 place-items-center rounded-full border border-white/25 bg-black/50 text-white backdrop-blur-[6px] disabled:opacity-60"
      >
        <ShoppingBag aria-hidden className="size-5" />
      </button>
      <span
        aria-hidden
        className="pointer-events-none absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-xs font-semibold text-black"
      >
        {line ? <RollingNumber value={line.quantity} /> : <Plus className="size-3" strokeWidth={3} />}
      </span>
      <span role="status" className="sr-only">
        {line ? inCartText(line, copy.single) : null}
      </span>
    </div>
  );
}
