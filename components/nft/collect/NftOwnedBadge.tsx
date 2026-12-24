import { Check } from "lucide-react";
import { RollingNumber } from "@/components/shared/RollingNumber";
import { cn } from "@/lib/utils";

/**
 * "You own 2" on the artwork's top-right corner, opposite its status badge (Hussain, NFT3c Gate 2: "visible and
 * easy / fast for the eye to see"): the one solid white mark on the card, so it reads at a glance on any photo
 * in both themes. While a purchase of the artwork is going through it says so instead. `long` is the popup's
 * wording ("You own 2 editions").
 */
export function NftOwnedBadge({
  count,
  single,
  collecting = false,
  long = false,
  className,
}: {
  count: number;
  single: boolean;
  collecting?: boolean;
  long?: boolean;
  className?: string;
}) {
  if (!collecting && count < 1) return null;
  const pill = cn(
    "inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-black shadow-sm ring-1 ring-black/10",
    className
  );
  if (collecting) {
    return (
      <span className={pill}>
        <span aria-hidden className="hm-spinner [--hm-spinner-size:0.75rem]" />
        Collecting…
      </span>
    );
  }
  return (
    <span className={pill}>
      <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
      {single ? (
        "You own it"
      ) : (
        <span>
          You own <RollingNumber value={count} />
          {/* On a phone the status badge shares the artwork's width: the short wording keeps them apart. */}
          {long ? <span className="max-sm:sr-only">{count === 1 ? " edition" : " editions"}</span> : null}
        </span>
      )}
    </span>
  );
}
