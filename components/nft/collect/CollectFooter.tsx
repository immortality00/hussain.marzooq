"use client";

import { useState } from "react";
import { Button } from "@/components/shared/Button";
import type { ResaleListing } from "@/lib/nft/history";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect, useOwnership } from "./CollectProvider";
import { BurnPanel } from "./move/BurnPanel";
import { MoveResult } from "./move/MoveResult";
import { SendPanel } from "./move/SendPanel";
import { PurchasePanel } from "./PurchasePanel";
import type { MoveKind } from "./useMoveStore";
import { inFlight } from "./purchase-phase";

/**
 * The NFT window's footer for an artwork minted and sold here: the purchase panel and, for the connected wallet's
 * own copies, Send and Burn (Hussain, NFT3f: "the goal is to avoid sending collectors to other places as much as
 * possible"). A send or burn under way belongs to the page, like a purchase: reopening the window shows it.
 */
export function CollectFooter({
  item,
  listings,
  inquiryHref,
  onViewCart,
}: {
  item: PublicNftItem;
  /** Collectors' listings of it, cheapest first: offered here once its own sale is over. */
  listings: ResaleListing[];
  inquiryHref: string;
  onViewCart?: () => void;
}) {
  const collect = useCollect();
  const { owned, single } = useOwnership(item);
  const [open, setOpen] = useState<MoveKind | null>(null);
  if (!collect) return null;

  const { moves, purchase, collector } = collect;
  const phase = moves.phaseOf(item.id);
  const holder = collector.address;
  const commercial = single && item.token?.commercialRights === "sold";
  // Something else is going through (a purchase anywhere, the cart, or another artwork's send or burn): this one waits.
  const waiting = Boolean(purchase.current && inFlight(purchase.current.phase)) || collect.cart.busy || (moves.busy && phase.kind === "idle");

  const close = () => {
    setOpen(null);
    moves.reset(item.id);
  };

  if (phase.kind !== "idle") {
    return <MoveResult phase={phase} onAgain={() => moves.reset(item.id)} onDone={close} />;
  }
  if (open && holder && owned > 0) {
    return open === "send" ? (
      <SendPanel
        holder={holder}
        owned={owned}
        commercial={commercial}
        disabled={waiting}
        onSend={(to, amount) => void moves.start(item, { kind: "send", to, amount }, holder)}
        onCancel={close}
      />
    ) : (
      <BurnPanel
        owned={owned}
        single={single}
        commercial={commercial}
        disabled={waiting}
        onBurn={(amount) => void moves.start(item, { kind: "burn", amount }, holder)}
        onCancel={close}
      />
    );
  }

  return (
    <div className="space-y-3">
      <PurchasePanel item={item} listings={listings} inquiryHref={inquiryHref} onViewCart={onViewCart} />
      {holder && owned > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className="text-sm text-muted-foreground">{single ? "Your copy" : "Your copies"}</span>
          <div className="flex gap-2">
            <Button disabled={waiting} className="disabled:opacity-60" onClick={() => setOpen("send")}>
              Send
            </Button>
            <Button disabled={waiting} className="disabled:opacity-60" onClick={() => setOpen("burn")}>
              Burn
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
