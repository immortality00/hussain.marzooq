"use client";

import { buttonClasses } from "@/components/shared/Button";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { InCartNote } from "./InCartNote";
import { useAddCopy } from "./useAddCopy";

const WIDE = "w-full justify-center disabled:opacity-60";

/**
 * The flipped card's actions for an artwork collected here (Hussain, NFT3c: the card's Buy opening the window was
 * "not efficient"): Buy puts it in the cart and opens the cart to check out; Add to cart adds a copy and stays — and
 * keeps adding one while the listing allows more, the cart's count said under it. The face is a hover view, so they
 * stay out of the Tab order like its Inquire (the window is the keyboard's way).
 */
export function CardCartButtons({ item, free }: { item: PublicNftItem; free: boolean }) {
  const copy = useAddCopy(item);
  if (!copy) return null;

  const { cart, busy, line } = copy;
  const press = (action: () => void) => (event: React.MouseEvent) => {
    event.stopPropagation();
    action();
  };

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
      <button type="button" tabIndex={-1} disabled={copy.disabled} onClick={press(copy.add)} className={buttonClasses("ghost", WIDE, true)}>
        Add to cart
      </button>
      {line ? <InCartNote line={line} single={copy.single} onImage className="col-span-2 -my-1" /> : null}
    </>
  );
}
