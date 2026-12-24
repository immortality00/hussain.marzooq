"use client";

import { useState } from "react";
import { Button } from "@/components/shared/Button";
import { useNow } from "@/hooks/useNow";
import type { ResaleListing } from "@/lib/nft/history";
import { isExpired, offersHoldingText, type OpenOffer } from "@/lib/nft/offers";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect, useOwnership } from "./CollectProvider";
import { BurnPanel } from "./move/BurnPanel";
import { MoveResult } from "./move/MoveResult";
import { SendPanel } from "./move/SendPanel";
import { AcceptPanel } from "./offer/AcceptPanel";
import { EMPTY_OFFER, OfferPanel } from "./offer/OfferPanel";
import { useCanOffer } from "./offer/useCanOffer";
import { PurchasePanel } from "./PurchasePanel";
import { inFlight } from "./purchase-phase";

type Open = "send" | "burn" | "offer" | "accept";

/** Offers the connected holder could accept now: open, not their own, highest first. */
const acceptable = (offers: OpenOffer[], holder: string, now: Date) =>
  offers.filter((offer) => offer.maker !== holder && !isExpired(offer, now)).sort((a, b) => b.amountMutez - a.amountMutez || a.id - b.id);

/**
 * The NFT window's footer for an artwork minted and sold here: the purchase panel, Make an offer (NFT3i: listed or
 * not) and, for the connected wallet's own copies, Send, Burn and Accept an offer (Hussain, NFT3f: "the goal is to
 * avoid sending collectors to other places as much as possible"). A send, burn or offer under way belongs to the page,
 * like a purchase: reopening the window shows it.
 */
export function CollectFooter({
  item,
  listings,
  offers,
  offersRoyalty,
  inquiryHref,
  onViewCart,
}: {
  item: PublicNftItem;
  /** Collectors' listings of it, cheapest first: offered here once its own sale is over. */
  listings: ResaleListing[];
  /** Offers still holding tez on it, as the window read them. */
  offers: OpenOffer[];
  /** Its royalty for offers a holder accepts, in basis points; null when none is recorded (holders can't accept yet). */
  offersRoyalty: number | null;
  inquiryHref: string;
  onViewCart?: () => void;
}) {
  const collect = useCollect();
  const { owned, single } = useOwnership(item);
  const [open, setOpen] = useState<Open | null>(null);
  const [draft, setDraft] = useState(EMPTY_OFFER);
  const now = useNow();
  const canOffer = useCanOffer(item);
  if (!collect) return null;

  const { moves, purchase, collector } = collect;
  const phase = moves.phaseOf(item.id);
  const holder = collector.address;
  const commercial = single && item.token?.commercialRights === "sold";
  // Something else is going through (a purchase anywhere, the cart, or another artwork's send, burn or offer): this one waits.
  const waiting = Boolean(purchase.current && inFlight(purchase.current.phase)) || collect.cart.busy || (moves.busy && phase.kind === "idle");

  const close = () => {
    setOpen(null);
    setDraft(EMPTY_OFFER);
    moves.reset(item.id);
  };

  if (phase.kind !== "idle") {
    return <MoveResult phase={phase} onAgain={() => moves.reset(item.id)} onDone={close} />;
  }
  const edition = item.token?.facts?.edition ?? null;
  const toAccept = holder && owned > 0 && now ? acceptable(offers, holder, new Date(now)) : [];
  // Hussain's own copies aren't burned while an offer on the artwork holds its maker's tez, here as in the admin.
  const burnBlock = holder === TEZOS_CONTRACTS.creator ? offersHoldingText(offers.length) : null;

  if (open === "offer" && canOffer && edition) {
    return (
      <OfferPanel
        draft={draft}
        onDraft={setDraft}
        floorMutez={edition.floorMutez}
        disabled={waiting}
        onOffer={(amountMutez, days) => void moves.start(item, { kind: "offer", amountMutez, days }, null)}
        onCancel={close}
      />
    );
  }
  if (open === "accept" && holder && toAccept.length && offersRoyalty !== null) {
    return (
      <AcceptPanel
        offers={toAccept}
        royalty={offersRoyalty}
        commercial={commercial}
        disabled={waiting}
        onAccept={(offer, restMutez) => void moves.start(item, { kind: "accept", offerId: offer.id, maker: offer.maker, restMutez }, holder)}
        onCancel={close}
      />
    );
  }
  if ((open === "send" || (open === "burn" && !burnBlock)) && holder && owned > 0) {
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
      <PurchasePanel
        item={item}
        listings={listings}
        inquiryHref={inquiryHref}
        onViewCart={onViewCart}
        onOffer={canOffer ? () => setOpen("offer") : undefined}
      />
      {holder && owned > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className="text-sm text-muted-foreground max-sm:sr-only">{single ? "Your copy" : "Your copies"}</span>
          <div className="flex flex-wrap gap-2">
            {toAccept.length && offersRoyalty !== null ? (
              <Button variant="solid" disabled={waiting} className="disabled:opacity-60" onClick={() => setOpen("accept")}>
                {toAccept.length === 1 ? "Accept the offer" : `Accept an offer (${toAccept.length})`}
              </Button>
            ) : null}
            <Button disabled={waiting} className="disabled:opacity-60" onClick={() => setOpen("send")}>
              Send
            </Button>
            <Button disabled={waiting || burnBlock !== null} className="disabled:opacity-60" onClick={() => setOpen("burn")}>
              Burn
            </Button>
          </div>
          {burnBlock ? <p className="w-full text-xs text-muted-foreground">Burn is off. {burnBlock}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
