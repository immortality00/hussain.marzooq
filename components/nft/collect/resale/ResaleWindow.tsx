"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/shared/Button";
import { estimateText, resaleCostMutez } from "@/lib/nft/cart";
import { marketplaceName, type ResaleListing } from "@/lib/nft/history";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { CurrencyMark } from "../../CurrencyMark";
import { BuyProgress } from "../BuyProgress";
import { CollectSheet } from "../CollectSheet";
import { useCollect, type Collect } from "../CollectProvider";
import { LineThumb } from "../LineThumb";
import { inFlight } from "../purchase-phase";
import { PurchaseStatus } from "../PurchaseStatus";
import { QuantityStepper } from "../QuantityStepper";
import { TezPrice } from "../TezPrice";
import { ChooseWallet, WalletRow } from "../WalletChoice";
import { WalletLink } from "../WalletLink";

const WIDE = "w-full justify-center disabled:opacity-60";

/** The flipped card's purchase of a collector's listing, in its own pop-up (useResaleWindow). */
export function ResaleWindow({ items }: { items: PublicNftItem[] }) {
  const collect = useCollect();
  const shown = collect?.resale.shown ?? null;
  const item = shown ? (items.find((entry) => entry.id === shown.id) ?? null) : null;
  if (!collect || !shown || !item) return null;
  return <ResaleSheet key={`${shown.id}:${shown.listing.ask}`} collect={collect} item={item} listing={shown.listing} />;
}

/**
 * One listing: the artwork, its seller and marketplace, the copies up to what the listing holds, the total and the
 * network costs, then Buy — the listing read again from the chain, the wallet, the chain's confirmation, each step
 * shown here — and how it went. A price or copies that moved meanwhile show here, and Buy goes on at them.
 */
function ResaleSheet({ collect, item, listing }: { collect: Collect; item: PublicNftItem; listing: ResaleListing }) {
  const [quantity, setQuantity] = useState(1);
  const { purchase, resale, collector } = collect;
  const phase = purchase.phaseOf(item.id);
  const running = inFlight(phase);
  // Another artwork's purchase, the cart's checkout, a send or a burn: this one waits for it.
  const elsewhere = collect.busy && !running;
  // Bought, or sent and not yet seen on the chain: nothing more to do here.
  const settled = phase.kind === "done" || phase.kind === "slow";
  const count = Math.min(Math.max(1, quantity), listing.editions);
  const tokenId = item.token?.tokenId;
  const holds = tokenId !== undefined && (collector.owned?.[String(tokenId)] ?? 0) > 0;

  const footer = (
    <>
      {phase.kind !== "busy" && !settled ? (
        <div className="space-y-1">
          <div className="flex items-baseline justify-between text-sm text-muted-foreground">
            <span>Total</span>
            <span className="text-base font-semibold text-foreground">
              <TezPrice mutez={listing.priceMutez * count} />
            </span>
          </div>
          <div className="flex items-baseline justify-between text-xs text-muted-foreground">
            <span>Network costs</span>
            <span>
              about {estimateText(resaleCostMutez(holds))} <CurrencyMark currency="XTZ" />
            </span>
          </div>
        </div>
      ) : null}

      {phase.kind === "busy" ? <BuyProgress step={phase.step} seed={phase.seed} head={phase.head} resale /> : null}
      <PurchaseStatus phase={phase} objktUrl={item.token?.objktUrl ?? null} />
      {elsewhere ? <p className="text-sm text-muted-foreground">Another purchase is going through.</p> : null}

      {phase.kind === "choose-wallet" ? (
        <ChooseWallet address={phase.address} action="Buy" onContinue={(another) => void purchase.continueWith(another)} />
      ) : phase.kind !== "busy" && !settled ? (
        <Button variant="solid" className={WIDE} disabled={collect.busy} onClick={() => void purchase.buyResale(item, listing, count, resale.follow)}>
          Buy
        </Button>
      ) : null}

      {purchase.wallet && !running && !settled ? (
        <WalletRow address={purchase.wallet} disabled={collect.busy} onSwitch={() => void purchase.switchWallet(item.id)} />
      ) : null}
    </>
  );

  return (
    <CollectSheet title="In secondary" onClose={resale.close} footer={footer}>
      <div className="flex gap-3 py-3">
        <LineThumb item={item} />
        <div className="min-w-0 flex-1 space-y-1">
          <Link href={item.href} className="block pt-1 font-semibold wrap-anywhere hover:underline hover:underline-offset-4">
            {item.title || "An artwork"}
          </Link>
          <p className="text-xs text-muted-foreground">
            <WalletLink address={listing.seller} /> · {marketplaceName(listing.marketplace)}
            {listing.editions > 1 ? ` · ${listing.editions} copies` : ""}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-sm">
            <span className="font-semibold">
              <TezPrice mutez={listing.priceMutez} />
              {count > 1 ? <span className="font-normal text-muted-foreground"> × {count}</span> : null}
            </span>
            {listing.editions > 1 && !running && !settled ? (
              <QuantityStepper value={count} max={listing.editions} disabled={collect.busy} onChange={setQuantity} />
            ) : null}
          </div>
        </div>
      </div>
    </CollectSheet>
  );
}
