import type { PublicNftItem } from "@/lib/server/public-nfts";
import { CurrencyMark } from "./CurrencyMark";
import { TezPrice } from "./collect/TezPrice";

/** The currency after a price: its mark on the card, its code ("XTZ") where `named`, in the window's Price box. */
function Currency({ code, named }: { code: PublicNftItem["nft"]["currency"]; named: boolean }) {
  return named ? <>{code}</> : <CurrencyMark currency={code} />;
}

// The price on the card and in the window: the number, then its currency; "–" and the currency when it has no price
// (Hussain, NFT3i Gate 2: "if there is no price .. it shows - xtz"). `closed`: its sale closed while the page was open
// (an open edition's end passing), so its own price is no longer one it can be collected at.
export function NftPrice({ item, closed = false, named = false }: { item: PublicNftItem; closed?: boolean; named?: boolean }) {
  const none = (
    <span className="whitespace-nowrap">
      – <Currency code={item.nft.currency} named={named} />
    </span>
  );
  // Minted here: the chain's price, exact, shown only while it can be collected at it; Free at a free artwork's 1 mutez.
  if (item.token) {
    if (item.token.priceMutez !== null && !closed) return <TezPrice mutez={item.token.priceMutez} named={named} />;
    // The artist's own sale is closed: the cheapest collector's listing (Hussain: "that's royalty for me"), the price
    // then where it is (NFT2d Gate 2: "it's the price .. then ( on secondary )").
    if (item.token.resale) {
      return (
        <>
          <TezPrice mutez={item.token.resale.lowestMutez} named={named} />{" "}
          <span className="font-normal whitespace-nowrap opacity-70">(on secondary)</span>
        </>
      );
    }
    return none;
  }
  if (item.nft.price === null) return none;
  return (
    <span className="whitespace-nowrap">
      {item.nft.price} <Currency code={item.nft.currency} named={named} />
    </span>
  );
}
