"use client";

import { ShoppingBag } from "lucide-react";
import { RollingNumber } from "@/components/shared/RollingNumber";
import { chipClasses } from "@/components/shared/chip-classes";
import { useCollect } from "../CollectProvider";

/**
 * The cart, at the end of the NFT page's search bar beside Connect wallet: shown while it holds an artwork (or its
 * checkout is going through), with the count rolling as it changes. Opens the cart window.
 */
export function CartButton() {
  const cart = useCollect()?.cart;
  if (!cart || (!cart.count && !cart.busy)) return null;
  return (
    <button
      type="button"
      onClick={cart.openWindow}
      aria-label={`Cart, ${cart.count} ${cart.count === 1 ? "artwork" : "artworks"}`}
      className={chipClasses(false, "shrink-0 gap-2 text-foreground")}
    >
      {cart.busy ? <span aria-hidden className="hm-spinner [--hm-spinner-size:1rem]" /> : <ShoppingBag aria-hidden className="h-4 w-4" />}
      {/* Phones show the bag and the count: the bar holds the search and the wallet too. */}
      <span className="hidden sm:inline">Cart</span>
      <span aria-hidden className="hidden text-muted-foreground sm:inline">
        ·
      </span>
      <RollingNumber value={cart.count} />
    </button>
  );
}
