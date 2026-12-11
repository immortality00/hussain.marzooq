"use client";

import { Check } from "lucide-react";
import { inCartText, type CartLine } from "@/lib/nft/cart";
import { cn } from "@/lib/utils";

/**
 * What the cart holds of this artwork, under its Add to cart (the button stays: more copies can be added from here),
 * with a way to the cart. The window's tone, or the flipped card's light text on dark (`onImage`).
 */
export function InCartNote({
  line,
  single,
  onView,
  onImage = false,
  className,
}: {
  line: CartLine;
  single: boolean;
  onView?: () => void;
  onImage?: boolean;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm",
        onImage ? "text-xs text-white/75" : "text-muted-foreground",
        className
      )}
    >
      <Check aria-hidden className="size-4" />
      <span>{inCartText(line, single)}</span>
      {onView ? (
        <button
          type="button"
          onClick={onView}
          className={cn("hm-press hm-press-quick underline underline-offset-4", onImage ? "hover:text-white" : "hover:text-foreground")}
        >
          View cart
        </button>
      ) : null}
    </p>
  );
}
