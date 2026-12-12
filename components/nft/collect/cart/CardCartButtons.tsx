"use client";

import { buttonClasses } from "@/components/shared/Button";
import { useNow } from "@/hooks/useNow";
import { cartRoom } from "@/lib/nft/cart";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "../CollectProvider";
import { boughtIn, itemTerms } from "../terms";
import { InCartNote } from "./InCartNote";

const WIDE = "w-full justify-center disabled:opacity-60";

/**
 * The flipped card's actions for an artwork collected here (Hussain, NFT3c: the card's Buy opening the window was
 * "not efficient"): Buy puts it in the cart and opens the cart to check out; Add to cart adds a copy and stays — and
 * keeps adding one while the listing allows more, the cart's count said under it. The face is a hover view, so they
 * stay out of the Tab order like its Inquire (the window is the keyboard's way).
 */
export function CardCartButtons({ item, free }: { item: PublicNftItem; free: boolean }) {
  const now = useNow();
  const collect = useCollect();
  if (!collect) return null;

  const { cart, busy } = collect;
  const cartLine = cart.lines.find((entry) => entry.id === item.id);
  const terms = now === null ? null : itemTerms(item, now, boughtIn(collect.collector.bought, item));
  const room = terms ? cartRoom(cartLine, terms.maxQuantity) : cartLine ? 0 : 1;
  const press = (action: () => void) => (event: React.MouseEvent) => {
    event.stopPropagation();
    action();
  };
  const addOne = () => cart.add({ id: item.id, quantity: (cartLine?.quantity ?? 0) + 1, commercial: cartLine?.commercial ?? false });

  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        disabled={busy}
        onClick={press(() => cart.buyNow({ id: item.id, quantity: 1, commercial: false }))}
        className={buttonClasses("solid", WIDE, true)}
      >
        {free ? "Collect" : "Buy"}
      </button>
      <button type="button" tabIndex={-1} disabled={busy || room === 0} onClick={press(addOne)} className={buttonClasses("ghost", WIDE, true)}>
        Add to cart
      </button>
      {cartLine ? <InCartNote line={cartLine} single={item.token?.facts?.edition?.cap === 1} onImage className="col-span-2 -my-1" /> : null}
    </>
  );
}
