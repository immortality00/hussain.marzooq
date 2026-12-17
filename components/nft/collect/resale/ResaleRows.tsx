"use client";

import { useState } from "react";
import { Button, buttonClasses } from "@/components/shared/Button";
import { marketplaceName, type ResaleListing } from "@/lib/nft/history";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "../CollectProvider";
import { QuantityStepper } from "../QuantityStepper";
import { TezPrice } from "../TezPrice";
import { WalletLink } from "../WalletLink";

const ACTION = "shrink-0 px-4 py-2 text-xs";

/**
 * Buy on a listing the site can buy through objkt's marketplace (NFT3h): the copies, then the same purchase as the
 * sale's — its progress and result show in the window's footer, and it belongs to the page like any purchase.
 */
function BuyHere({ item, listing }: { item: PublicNftItem; listing: ResaleListing }) {
  const collect = useCollect();
  const [quantity, setQuantity] = useState(1);
  if (!collect) return null;
  if (collect.collector.address === listing.seller) return <span className="shrink-0 text-xs text-muted-foreground">Your listing</span>;
  const count = Math.min(Math.max(1, quantity), listing.editions);
  return (
    <div className="flex shrink-0 items-center gap-2">
      {listing.editions > 1 ? <QuantityStepper value={count} max={listing.editions} disabled={collect.busy} onChange={setQuantity} /> : null}
      <Button className={`${ACTION} disabled:opacity-60`} disabled={collect.busy} onClick={() => void collect.purchase.buyResale(item, listing, count)}>
        Buy
      </Button>
    </div>
  );
}

/**
 * Collectors' listings of the artwork, cheapest first. Bought here when the site can (objkt's marketplace, priced in
 * tez, where collecting is open); any other keeps a link to its marketplace.
 */
export function ResaleRows({ item, listings }: { item: PublicNftItem; listings: ResaleListing[] }) {
  const href = item.token?.objktUrl ?? "";
  const here = Boolean(item.token?.collectHere);
  return (
    <ol>
      {listings.map((listing) => (
        <li
          key={`${listing.ask ?? listing.seller}-${listing.priceMutez}-${listing.marketplace}`}
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0"
        >
          <div className="min-w-0 text-sm">
            <div className="font-semibold">
              <TezPrice mutez={listing.priceMutez} />
              {listing.editions > 1 ? <span className="font-normal text-muted-foreground"> · {listing.editions} copies</span> : null}
            </div>
            <div className="text-xs text-muted-foreground">
              <WalletLink address={listing.seller} /> · {marketplaceName(listing.marketplace)}
            </div>
          </div>
          {here && listing.ask !== undefined ? (
            <BuyHere item={item} listing={listing} />
          ) : (
            <a href={href} target="_blank" rel="noopener noreferrer" data-no-transition className={buttonClasses("ghost", ACTION)}>
              Buy on {marketplaceName(listing.marketplace)}
            </a>
          )}
        </li>
      ))}
    </ol>
  );
}
