"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Button } from "@/components/shared/Button";
import { FormStatus } from "@/components/shared/FormStatus";
import { ModalPortal } from "@/components/shared/ModalPortal";
import { useNow } from "@/hooks/useNow";
import { buyable, CART_LIMIT, cartTotalMutez, estimateText, networkCostMutez } from "@/lib/nft/cart";
import { FREE_MUTEZ } from "@/lib/nft/mint-fields";
import { explorerUrl, shortWallet } from "@/lib/nft/tezos-contracts";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { CurrencyMark } from "../../CurrencyMark";
import { BuyProgress } from "../BuyProgress";
import { useCollect } from "../CollectProvider";
import { TezPrice } from "../TezPrice";
import { boughtIn, itemTerms } from "../terms";
import { CartLineRow } from "./CartLineRow";
import { cartChecks } from "./useCartStore";

const WIDE = "w-full justify-center disabled:opacity-60";
const OUT = "underline underline-offset-4 hover:text-foreground";

/**
 * The cart: each artwork with its price as the page knows it now, the total of those that can be bought, an
 * estimate of the network costs, and Buy — every one in one wallet approval for the exact total (Collect when all of
 * them are free). Checkout runs here (useCartStore); closing the window keeps it going.
 */
export function CartWindow({ items }: { items: PublicNftItem[] }) {
  const now = useNow();
  const collect = useCollect();
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  if (!collect?.cart.open || now === null) return null;

  const { cart, collector } = collect;
  const { phase } = cart;
  const checks = cartChecks(cart.lines, byId, now, collector.bought);
  const ready = buyable(checks);
  const total = cartTotalMutez(checks);
  const free = ready.length > 0 && ready.every((check) => check.totalMutez <= FREE_MUTEZ * check.purchase.quantity && !check.purchase.commercial);
  const costs = networkCostMutez(ready.map((check) => check.purchase.tokenId), collector.owned, collector.bought);
  // Another artwork's purchase, or a send or burn, is going through: checkout waits for it.
  const elsewhere = collect.busy && !cart.busy;
  const locked = cart.busy || elsewhere;
  const label = free ? "Collect" : "Buy";

  return (
    <ModalPortal
      onClose={cart.closeWindow}
      label="Cart"
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[2rem] border bg-background shadow-2xl sm:rounded-[2rem]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b p-4">
          <h2 className="text-lg font-semibold">Cart</h2>
          <Button data-autofocus onClick={cart.closeWindow}>
            Close
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4" data-lenis-prevent>
          {cart.lines.length ? (
            <ul className="divide-y">
              {checks.map((check) => {
                const item = byId.get(check.line.id) ?? null;
                return (
                  <CartLineRow
                    key={check.line.id}
                    check={check}
                    item={item}
                    terms={item ? itemTerms(item, now, boughtIn(collector.bought, item)) : null}
                    note={cart.notes[check.line.id] ?? null}
                    disabled={locked}
                    onRemove={() => cart.remove(check.line.id)}
                    onChange={(patch) => cart.change(check.line.id, patch)}
                  />
                );
              })}
            </ul>
          ) : phase.kind !== "done" ? (
            <p className="py-6 text-sm text-muted-foreground">Your cart is empty.</p>
          ) : null}
          {cart.full || cart.lines.length >= CART_LIMIT ? (
            <p role="status" className="pb-3 text-sm text-muted-foreground">
              A cart holds up to {CART_LIMIT} artworks.
            </p>
          ) : null}
        </div>

        <div className="space-y-3 border-t p-4">
          {ready.length && phase.kind !== "busy" ? (
            <div className="space-y-1">
              <div className="flex items-baseline justify-between text-sm text-muted-foreground">
                <span>Total</span>
                <span className="text-base font-semibold text-foreground">
                  <TezPrice mutez={total} free={free} />
                </span>
              </div>
              <div className="flex items-baseline justify-between text-xs text-muted-foreground">
                <span>Network costs</span>
                <span>
                  about {estimateText(costs)} <CurrencyMark currency="XTZ" />
                </span>
              </div>
            </div>
          ) : null}

          {phase.kind === "busy" ? <BuyProgress step={phase.step} seed={phase.seed} head={phase.head} /> : null}
          {phase.kind === "changed" ? (
            <p role="status" aria-live="polite" className="text-sm">
              Some artworks changed since you added them. Check them, then buy again.
            </p>
          ) : null}
          {phase.kind === "error" ? <FormStatus status={{ type: "err", text: phase.text }} /> : null}
          {phase.kind === "slow" ? (
            <p role="status" aria-live="polite" className="text-sm">
              Sent. The chain hasn&apos;t confirmed it yet.{" "}
              <a href={explorerUrl(phase.hash)} target="_blank" rel="noopener noreferrer" className={OUT}>
                The operation on TzKT
              </a>
            </p>
          ) : null}
          {phase.kind === "done" ? (
            <div className="space-y-2">
              <FormStatus
                status={{
                  type: "ok",
                  text: phase.bought.length === 1 ? "Collected. It's in your wallet." : `Collected. ${phase.bought.length} artworks are in your wallet.`,
                }}
              />
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {phase.bought.map((artwork) => (
                  <Link key={artwork.id} href={artwork.href} className={OUT}>
                    {artwork.title}
                  </Link>
                ))}
                <a href={explorerUrl(phase.hash)} target="_blank" rel="noopener noreferrer" className={OUT}>
                  The operation on TzKT
                </a>
              </div>
            </div>
          ) : null}
          {elsewhere ? <p className="text-sm text-muted-foreground">Another purchase is going through.</p> : null}

          {phase.kind === "choose-wallet" ? (
            <div className="grid gap-2">
              <Button variant="solid" className={WIDE} onClick={() => void cart.continueWith(false)}>
                {label} with {shortWallet(phase.address)}
              </Button>
              <Button className={WIDE} onClick={() => void cart.continueWith(true)}>
                Use another wallet
              </Button>
            </div>
          ) : phase.kind !== "busy" && ready.length ? (
            <Button variant="solid" className={WIDE} disabled={locked} onClick={() => void cart.checkout(byId, collector.bought)}>
              {ready.length === 1 ? label : `${label} ${ready.length} artworks`}
            </Button>
          ) : null}

          {cart.wallet && phase.kind !== "choose-wallet" && phase.kind !== "busy" ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Wallet <span className="font-mono">{shortWallet(cart.wallet)}</span>
              </span>
              <button
                type="button"
                className="hm-press hm-press-quick underline underline-offset-4 hover:text-foreground disabled:opacity-60"
                disabled={locked}
                onClick={() => void cart.switchWallet()}
              >
                Use another wallet
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </ModalPortal>
  );
}
