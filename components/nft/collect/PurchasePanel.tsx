"use client";

import { useState } from "react";
import { Button } from "@/components/shared/Button";
import { useNow } from "@/hooks/useNow";
import { FREE_MUTEZ } from "@/lib/nft/mint-fields";
import { buyRefusal, lineTotalMutez, walletLimitText } from "@/lib/nft/purchase";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "./CollectProvider";
import { Countdown } from "./Countdown";
import { PurchaseStatus } from "./PurchaseStatus";
import { QuantityStepper } from "./QuantityStepper";
import { TezPrice } from "./TezPrice";
import { boughtIn, itemTerms } from "./terms";
import { BuyProgress } from "./BuyProgress";
import { InCartNote } from "./cart/InCartNote";
import { SecondaryOffer } from "./resale/SecondaryOffer";
import type { ResaleListing } from "@/lib/nft/history";
import { cartRoom } from "@/lib/nft/cart";
import { ChooseWallet, WalletRow } from "./WalletChoice";

const WIDE = "w-full justify-center disabled:opacity-60";

/**
 * The NFT window's footer for an artwork minted and sold here: its price, copies and commercial rights as the
 * chain offers them now (worked out at this second, so a sale that starts or ends while it's open turns by
 * itself), Buy — Collect for a free artwork — and Inquire. Buying is one wallet approval for the exact total;
 * the purchase belongs to the page (CollectProvider), so closing the window never loses it.
 */
export function PurchasePanel({
  item,
  listings,
  inquiryHref,
  onViewCart,
  onOffer,
}: {
  item: PublicNftItem;
  /** Collectors' listings of it, cheapest first: offered once its own sale can't be bought (the artist's comes first). */
  listings: ResaleListing[];
  inquiryHref: string;
  /** Opens the cart (the window closes first); the cart opens over the page otherwise. */
  onViewCart?: () => void;
  /** Opens the offer form (NFT3i): shown beside Inquire, listed or not. */
  onOffer?: () => void;
}) {
  const now = useNow();
  const collect = useCollect();
  const [quantity, setQuantity] = useState(1);
  // The rights choice starts as the cart has it, so the window and the cart never disagree.
  const [withRights, setWithRights] = useState(() => collect?.cart.lines.find((entry) => entry.id === item.id)?.commercial ?? false);
  const terms = now === null ? null : itemTerms(item, now, boughtIn(collect?.collector.bought, item));
  if (now === null || !collect) return null;
  // The site hasn't read this artwork from the chain yet: nothing to buy here for now, but it can be asked about.
  if (!terms) {
    return (
      <Button href={inquiryHref} className={WIDE}>
        Inquire
      </Button>
    );
  }

  const { purchase, moves, cart } = collect;
  const phase = purchase.phaseOf(item.id);
  if (phase.kind === "busy") return <BuyProgress step={phase.step} seed={phase.seed} head={phase.head} resale={phase.resale} />;

  // Another artwork's purchase, the cart's, or a send or burn is still going: Buy waits for it.
  const elsewhere = purchase.busyElsewhere(item.id) || moves.busy || cart.busy;
  // In the cart, its rights choice is the cart's (one choice, shown in both places); more copies can still be added.
  const cartLine = cart.lines.find((entry) => entry.id === item.id);
  const single = item.token?.facts?.edition?.cap === 1;
  const room = cartRoom(cartLine, terms.maxQuantity);
  const canBuy = terms.status === "available" && terms.priceMutez !== null && terms.maxQuantity > 0;
  const count = Math.min(Math.max(1, quantity), Math.max(1, terms.maxQuantity));
  const rights = (cartLine ? cartLine.commercial : withRights) && terms.commercialPriceMutez !== null;
  const chooseRights = (checked: boolean) => {
    setWithRights(checked);
    if (cartLine) cart.change(item.id, { commercial: checked, quantity: 1 });
  };
  const line = { tokenId: terms.tokenId, quantity: rights ? 1 : count, commercial: rights };
  // The copies chosen go on top of what the cart holds, within what one purchase may take.
  const addToCart = () => cart.add({ id: item.id, quantity: (cartLine?.quantity ?? 0) + Math.min(line.quantity, room), commercial: rights });
  const total = lineTotalMutez(line, terms);
  const free = terms.priceMutez !== null && terms.priceMutez <= FREE_MUTEZ;
  const holderRights = canBuy ? null : terms.rightsPriceMutez;
  const reason = canBuy || holderRights !== null ? null : buyRefusal(terms);
  const limit = walletLimitText(terms);

  return (
    <div className="space-y-3">
      {canBuy && terms.priceMutez !== null ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-lg font-semibold">
              <TezPrice mutez={terms.priceMutez} />
              {count > 1 ? <span className="font-normal text-muted-foreground"> × {count}</span> : null}
            </div>
            {terms.maxQuantity > 1 ? (
              <QuantityStepper value={count} max={terms.maxQuantity} disabled={elsewhere} onChange={setQuantity} />
            ) : null}
          </div>
          {limit ? <p className="text-xs text-muted-foreground">{limit}</p> : null}
          {terms.commercialPriceMutez !== null ? (
            <label className="flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-foreground"
                checked={rights}
                disabled={elsewhere}
                onChange={(event) => chooseRights(event.target.checked)}
              />
              <span>
                With commercial rights · +<TezPrice mutez={terms.commercialPriceMutez} />
              </span>
            </label>
          ) : null}
          {total !== null && (count > 1 || rights) ? (
            <div className="flex items-baseline justify-between text-sm text-muted-foreground">
              <span>Total</span>
              <span className="font-semibold text-foreground">
                <TezPrice mutez={total} free={free && !rights} />
              </span>
            </div>
          ) : null}
          <Countdown to={terms.end} prefix="Ends in" className="block text-xs text-muted-foreground" />
        </div>
      ) : holderRights !== null ? (
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Commercial rights, for its holder</span>
          <span className="font-semibold">
            <TezPrice mutez={holderRights} />
          </span>
        </div>
      ) : reason ? (
        <p className="text-sm text-muted-foreground">
          {reason}{" "}
          <Countdown to={terms.status === "scheduled" ? terms.start : null} prefix="Starts in" />
        </p>
      ) : null}
      {!canBuy && holderRights === null && listings.length && phase.kind !== "choose-wallet" ? (
        <SecondaryOffer key={item.id} item={item} listings={listings} disabled={elsewhere} />
      ) : null}

      {elsewhere ? (
        <p className="text-sm text-muted-foreground">
          {moves.busy ? `${moves.busyWith} is going through.` : cart.busy ? "The cart's purchase is going through." : "Another purchase is going through."}
        </p>
      ) : null}
      <PurchaseStatus phase={phase} objktUrl={item.token?.objktUrl ?? null} />

      {phase.kind === "choose-wallet" ? (
        <ChooseWallet
          address={phase.address}
          action={free && !rights && phase.pending.kind !== "resale" ? "Collect" : "Buy"}
          onContinue={(another) => void purchase.continueWith(another)}
        />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {canBuy ? (
            <Button variant="solid" className={WIDE} disabled={elsewhere} onClick={() => void purchase.start(item, { kind: "copy", line }, terms)}>
              {free && !rights ? "Collect" : "Buy"}
            </Button>
          ) : holderRights !== null ? (
            <Button variant="solid" className={WIDE} disabled={elsewhere} onClick={() => void purchase.start(item, { kind: "rights" }, terms)}>
              Buy the rights
            </Button>
          ) : null}
          {canBuy ? (
            <Button className={WIDE} disabled={elsewhere || room === 0} onClick={addToCart}>
              Add to cart
            </Button>
          ) : null}
          {canBuy && cartLine ? <InCartNote line={cartLine} single={single} onView={onViewCart ?? cart.openWindow} className="col-span-2" /> : null}
          <Button href={inquiryHref} className={`${WIDE}${(holderRights !== null && !canBuy) || onOffer ? "" : " col-span-2"}`}>
            Inquire
          </Button>
          {onOffer ? (
            <Button className={`${WIDE}${holderRights !== null && !canBuy ? " col-span-2" : ""}`} disabled={elsewhere} onClick={onOffer}>
              Make an offer
            </Button>
          ) : null}
        </div>
      )}

      {purchase.wallet && phase.kind !== "choose-wallet" ? (
        <WalletRow address={purchase.wallet} disabled={elsewhere} onSwitch={() => void purchase.switchWallet(item.id)} />
      ) : null}
    </div>
  );
}
