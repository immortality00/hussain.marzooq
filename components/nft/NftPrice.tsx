import type { PublicNftItem } from "@/lib/server/public-nfts";
import { CurrencyMark } from "./CurrencyMark";
import { TezPrice } from "./collect/TezPrice";

// The price on the card and in the window: the number, then its currency's mark. `closed`: its sale closed while the page
// was open (an open edition's end passing), so its own price is no longer one it can be collected at.
export function NftPrice({ item, closed = false }: { item: PublicNftItem; closed?: boolean }) {
  // Minted here: the chain's price, exact, shown only while it can be collected at it; Free at a free artwork's 1 mutez.
  if (item.token) {
    if (item.token.priceMutez !== null && !closed) return <TezPrice mutez={item.token.priceMutez} />;
    // The artist's own sale is closed: collectors' resale listings, the cheapest first (Hussain: "that's royalty for me").
    if (item.token.resale) {
      return (
        <span className="whitespace-nowrap">
          Resale from <TezPrice mutez={item.token.resale.lowestMutez} />
        </span>
      );
    }
    return <>—</>;
  }
  if (item.nft.price === null) return <>Price on request</>;
  return (
    <span className="whitespace-nowrap">
      {item.nft.price} <CurrencyMark currency={item.nft.currency} />
    </span>
  );
}
