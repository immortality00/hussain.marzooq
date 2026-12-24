"use client";

import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { connectNewWallet } from "@/hooks/useTezosWallet";
import { forgetCollector, keepHoldings, readCollector, readKeptHoldings, rememberCollector, subscribeCollector } from "@/lib/client/collector-wallet";
import { readHoldings, readPatiently, type Holdings } from "@/lib/client/nft-public-api";
import { disconnectWallet } from "@/lib/client/tezos-wallet";
import { chainFailure } from "@/lib/nft/contract-errors";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCartStore, type CartStore } from "./cart/useCartStore";
import { useResaleWindow, type ResaleWindowStore } from "./resale/useResaleWindow";
import { useOfferWindow, type OfferWindowStore } from "./offer/useOfferWindow";
import { useMoveStore, type MoveStore } from "./useMoveStore";
import { inFlight } from "./purchase-phase";
import { usePurchaseStore, type PurchaseStore } from "./usePurchase";

/** The connected collector, as the NFT page knows them: a public address and what it holds of this collection. */
export type Collector = {
  address: string | null;
  /** Copies the wallet holds, by token id; null until read. */
  owned: Record<string, number> | null;
  /** Copies the wallet has bought on the sale contract, by token id (its limit per wallet counts them); null until read. */
  bought: Record<string, number> | null;
  connecting: boolean;
  /** Why the last connect failed (a cancel says nothing). */
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
};

export type Collect = {
  purchase: PurchaseStore;
  moves: MoveStore;
  cart: CartStore;
  /** The pop-up a collector's listing is bought in from the flipped card. */
  resale: ResaleWindowStore;
  /** The pop-up an offer is made in from the flipped card. */
  offer: OfferWindowStore;
  collector: Collector;
  /** A purchase, the cart's checkout, a send or a burn is going through: everything else waits for it. */
  busy: boolean;
};

const CollectContext = createContext<Collect | null>(null);

const noAddress = () => null;

/**
 * The NFT page's purchases, its cart, its sends and burns, and its connected collector, shared by the cards, the
 * window and the search bar. One goes through at a time.
 * No wallet code loads until Connect wallet or Buy is pressed: the address kept from an earlier visit is enough
 * to ask the chain (through the site) which artworks that wallet holds.
 */
export function CollectProvider({ onFresh, children }: { onFresh: (item: PublicNftItem) => void; children: ReactNode }) {
  const address = useSyncExternalStore(subscribeCollector, readCollector, noAddress);
  const [held, setHeld] = useState<({ address: string } & Holdings) | null>(null);
  const [reads, setReads] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!address) return;
    let live = true;
    readPatiently(() => readHoldings(address), () => live)
      .then((holdings) => {
        if (!live) return;
        setHeld({ address, ...holdings });
        keepHoldings({ address, ...holdings });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [address, reads]);

  // A confirmed purchase: read the wallet's copies again, so its label appears (or its count rolls) at once.
  const purchase = usePurchaseStore(onFresh, () => setReads((count) => count + 1));
  // A confirmed send or burn: the same, so the label's count rolls down (or the label goes).
  const moves = useMoveStore(onFresh, () => setReads((count) => count + 1));
  // A confirmed cart: the same, for every artwork it bought.
  const cart = useCartStore(onFresh, () => setReads((count) => count + 1));
  const resale = useResaleWindow(purchase);
  const offer = useOfferWindow(moves);

  // Until this visit's read: what the wallet held at the last one.
  const kept = useMemo(() => (address ? readKeptHoldings(address) : null), [address]);
  const holdings = held && held.address === address ? held : kept;

  async function connect() {
    setConnecting(true);
    setError(null);
    try {
      rememberCollector(await connectNewWallet());
      setReads((count) => count + 1);
    } catch (failure) {
      const reason = chainFailure(failure, "collector");
      if (!reason.cancelled) setError(`Not connected: ${reason.text}`);
    } finally {
      setConnecting(false);
    }
  }

  async function disconnect() {
    forgetCollector();
    setHeld(null);
    setError(null);
    await disconnectWallet().catch(() => undefined);
  }

  const collector: Collector = {
    address,
    owned: holdings?.owned ?? null,
    bought: holdings?.bought ?? null,
    connecting,
    error,
    connect,
    disconnect,
  };
  const busy = Boolean(purchase.current && inFlight(purchase.current.phase)) || moves.busy || cart.busy;
  return <CollectContext.Provider value={{ purchase, moves, cart, resale, offer, collector, busy }}>{children}</CollectContext.Provider>;
}

/** The page's purchases and collector; null outside the NFT page (a card shown elsewhere has neither). */
export const useCollect = () => useContext(CollectContext);

/** How the connected wallet stands with this artwork: copies held, and whether a purchase of it is going through. */
export function useOwnership(item: PublicNftItem) {
  const collect = useCollect();
  const tokenId = item.token?.tokenId;
  const owned = tokenId === undefined ? 0 : (collect?.collector.owned?.[String(tokenId)] ?? 0);
  const collecting = Boolean(
    collect &&
      ((inFlight(collect.purchase.phaseOf(item.id)) && collect.purchase.current?.id === item.id) || (collect.cart.busy && collect.cart.has(item.id)))
  );
  const single = item.token?.facts?.edition?.cap === 1 || item.nft.editionType === "1/1";
  return { owned, collecting, single };
}
