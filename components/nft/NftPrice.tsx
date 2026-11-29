import type { PublicNftItem } from "@/lib/server/public-nfts";
import { CurrencyMark } from "./CurrencyMark";

// The price on the card and in the window: the number, then its currency's mark.
export function NftPrice({ item }: { item: PublicNftItem }) {
  // Minted here: the price is the chain's, shown only while it can be collected at it.
  if (item.token && item.nft.price === null) return <>—</>;
  if (item.token?.free) return <>Free</>;
  if (item.nft.price === null) return <>Price on request</>;
  return (
    <span className="whitespace-nowrap">
      {item.nft.price} <CurrencyMark currency={item.nft.currency} />
    </span>
  );
}
