"use client";

import { useState } from "react";
import { Button, buttonClasses } from "@/components/shared/Button";
import { marketplaceName, type ResaleListing } from "@/lib/nft/history";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { SECONDARY_LABEL } from "../../lib";
import { useCollect } from "../CollectProvider";
import { QuantityStepper } from "../QuantityStepper";
import { TezPrice } from "../TezPrice";
import { WalletLink } from "../WalletLink";

const WIDE = "w-full justify-center disabled:opacity-60";

/**
 * The window's footer once the artist's own sale can't be bought (sold out, ended, paused): a collector's listing of
 * it, so the window always offers a way to collect it (Hussain, NFT3h Gate 2: "Available in secondary"). The
 * cheapest one the site can buy on objkt, else the cheapest anywhere with a link to its marketplace. The connected
 * wallet's own listings are left out. The rest are in the side panel's In secondary box.
 */
export function SecondaryOffer({ item, listings, disabled }: { item: PublicNftItem; listings: ResaleListing[]; disabled: boolean }) {
  const collect = useCollect();
  const [quantity, setQuantity] = useState(1);
  const others = listings.filter((listing) => listing.seller !== collect?.collector.address);
  const buyable = item.token?.collectHere && collect ? others.find((listing) => listing.ask !== undefined) : undefined;
  const listing = buyable ?? others[0];
  if (!listing) return null;
  const count = buyable ? Math.min(Math.max(1, quantity), listing.editions) : 1;

  return (
    <div className="space-y-2">
      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">{SECONDARY_LABEL}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-lg font-semibold">
            <TezPrice mutez={listing.priceMutez} />
            {count > 1 ? <span className="font-normal text-muted-foreground"> × {count}</span> : null}
          </div>
          <div className="text-xs text-muted-foreground">
            <WalletLink address={listing.seller} /> · {marketplaceName(listing.marketplace)}
            {listing.editions > 1 ? ` · ${listing.editions} copies` : ""}
          </div>
        </div>
        {buyable && listing.editions > 1 ? (
          <QuantityStepper value={count} max={listing.editions} disabled={disabled} onChange={setQuantity} />
        ) : null}
      </div>
      {count > 1 ? (
        <div className="flex items-baseline justify-between text-sm text-muted-foreground">
          <span>Total</span>
          <span className="font-semibold text-foreground">
            <TezPrice mutez={listing.priceMutez * count} />
          </span>
        </div>
      ) : null}
      {buyable && collect ? (
        <Button variant="solid" className={WIDE} disabled={disabled} onClick={() => void collect.purchase.buyResale(item, listing, count)}>
          Buy
        </Button>
      ) : (
        <a href={item.token?.objktUrl ?? ""} target="_blank" rel="noopener noreferrer" data-no-transition className={buttonClasses("solid", WIDE)}>
          Buy on {marketplaceName(listing.marketplace)}
        </a>
      )}
    </div>
  );
}
