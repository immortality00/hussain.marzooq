"use client";

import { useRef, useState } from "react";
import { connectNewWallet, rememberedWallet, useTezosWallet } from "@/hooks/useTezosWallet";
import { readCollector, rememberCollector } from "@/lib/client/collector-wallet";
import { followOperation, ListingRefused, readListing, readResaleAsk } from "@/lib/client/nft-public-api";
import { sendCalls } from "@/lib/client/tezos-wallet";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { chainFailure } from "@/lib/nft/contract-errors";
import type { ResaleListing } from "@/lib/nft/history";
import { newProgressSeed } from "@/lib/nft/progress-lines";
import { purchaseCalls, rightsCall, termsChange, type PurchaseTerms } from "@/lib/nft/purchase";
import { askChange, resaleCall, type ResaleAsk } from "@/lib/nft/resale";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { BuyStep } from "./BuyProgress";
import { doneText, IDLE, inFlight, rightsChange, type PurchasePhase, type PurchaseWhat } from "./purchase-phase";
import { itemTerms } from "./terms";

export type PurchaseStore = ReturnType<typeof usePurchaseStore>;

/**
 * The NFT page's purchases — from the sale, or a collector's listing on objkt — one at a time, kept above the window
 * so closing it, or stepping to another artwork, never loses one: the sale (or listing) re-read from the chain
 * (anything changed is said, and nothing is sent),
 * the wallet (a remembered one is shown first), the contract asked before the wallet opens, one approval, then
 * TzKT's confirmation. `onFresh` receives the artwork as the chain holds it; `onCollected` the buying wallet.
 */
export function usePurchaseStore(onFresh: (item: PublicNftItem) => void, onCollected?: (wallet: string) => void) {
  const wallet = useTezosWallet({ restore: false });
  const [current, setCurrent] = useState<{ id: string; phase: PurchasePhase } | null>(null);
  const running = useRef(false);
  // What the purchase under way sends, once its terms are read (built for the account that signs it).
  const job = useRef<{ build: ((sender: string) => ContractCall[]) | null; seed: number; resale: boolean } | null>(null);

  const set = (id: string, phase: PurchasePhase) => setCurrent({ id, phase });
  const step = (id: string, next: BuyStep, head: number | null = null) =>
    set(id, { kind: "busy", step: next, seed: job.current?.seed ?? 0, head, resale: job.current?.resale ?? false });

  async function send(id: string, what: PurchaseWhat, build: (sender: string) => ContractCall[]) {
    step(id, "wallet");
    let buyer = "";
    const sent = await sendCalls((sender) => {
      buyer = sender;
      return build(sender);
    });
    if (buyer) rememberCollector(buyer);
    step(id, "chain");
    const follow = await followOperation(id, sent.hash, { onPending: (head) => step(id, "chain", head) });
    if (follow.state === "confirmed") {
      onFresh(follow.item);
      if (buyer) onCollected?.(buyer);
      return set(id, { kind: "done", hash: sent.hash, text: doneText(what) });
    }
    if (follow.state === "timeout") return set(id, { kind: "slow", hash: sent.hash });
    set(id, { kind: "error", text: "Not bought: the chain refused it. Only the network fee was spent." });
  }

  async function run(id: string, work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    try {
      await work();
    } catch (error) {
      const failure = chainFailure(error, job.current?.resale ? "resale" : "collector");
      set(id, failure.cancelled ? IDLE : { kind: "error", text: `Not bought: ${failure.text}` });
    } finally {
      running.current = false;
    }
  }

  /** The wallet: the connected one, else a remembered one shown first, else a new connection; then the purchase. */
  async function withWallet(id: string, what: PurchaseWhat, build: (sender: string) => ContractCall[]) {
    if (!wallet.address) {
      step(id, "wallet");
      const remembered = await rememberedWallet();
      if (remembered) return set(id, { kind: "choose-wallet", address: remembered, pending: what });
      rememberCollector(await connectNewWallet());
    }
    await send(id, what, build);
  }

  /** Starts a purchase of `item` from the sale, on the terms its panel showed (`seen`). */
  function start(item: PublicNftItem, what: Exclude<PurchaseWhat, { kind: "resale" }>, seen: PurchaseTerms) {
    if (running.current) return;
    job.current = { build: null, seed: newProgressSeed(), resale: false };
    return run(item.id, async () => {
      step(item.id, "check");
      const reply = await readListing(item.id, { wallet: wallet.address ?? readCollector() ?? undefined });
      if (reply.state !== "read") throw new Error("The site couldn't read the artwork. Try again.");
      onFresh(reply.item);
      const now = itemTerms(reply.item, Date.now(), reply.bought ?? null);
      if (!now) return set(item.id, { kind: "error", text: "This artwork isn't sold here." });
      const change = what.kind === "copy" ? termsChange(what.line, seen, now) : rightsChange(seen, now);
      if (change) return set(item.id, { kind: "note", text: change });
      const build = (sender: string) => (what.kind === "copy" ? purchaseCalls([{ line: what.line, terms: now }], sender) : [rightsCall(now)]);
      job.current = { build, seed: job.current?.seed ?? newProgressSeed(), resale: false };
      await withWallet(item.id, what, build);
    });
  }

  /**
   * Starts a purchase of `quantity` copies from a collector's listing of `item` on objkt (its row in the window, or the
   * flipped card's pop-up): the listing re-read from the marketplace on the chain first — a new price or fewer copies
   * is said, and nothing sent. `onRead` receives the listing as the chain holds it, so what shows it can follow.
   */
  function buyResale(item: PublicNftItem, listing: ResaleListing, quantity: number, onRead?: (ask: ResaleAsk) => void) {
    if (running.current || listing.ask === undefined) return;
    const askId = listing.ask;
    job.current = { build: null, seed: newProgressSeed(), resale: true };
    return run(item.id, async () => {
      step(item.id, "check");
      const ask = await readResaleAsk(item.id, askId).catch((error: unknown) => {
        // Refused: the page takes the artwork as the site now holds it, so a card offering a listing that sold drops it.
        if (error instanceof ListingRefused) onFresh(error.item);
        throw error;
      });
      onRead?.(ask);
      const change = askChange(listing, quantity, ask);
      if (change) return set(item.id, { kind: "note", text: change });
      const build = (sender: string) => [resaleCall(ask, quantity, sender)];
      job.current = { build, seed: job.current?.seed ?? newProgressSeed(), resale: true };
      await withWallet(item.id, { kind: "resale", quantity }, build);
    });
  }

  /** Goes on with the remembered wallet shown, or with another one picked in the wallet's window. */
  function continueWith(another: boolean) {
    const phase = current?.phase;
    const build = job.current?.build;
    if (!current || phase?.kind !== "choose-wallet" || !build) return;
    const { id } = current;
    return run(id, async () => {
      if (another) {
        step(id, "wallet");
        rememberCollector(await connectNewWallet());
      }
      await send(id, phase.pending, build);
    });
  }

  /** Lets the shown wallet go and picks another, with nothing bought. */
  function switchWallet(id: string) {
    job.current = { build: null, seed: newProgressSeed(), resale: false };
    return run(id, async () => {
      step(id, "wallet");
      rememberCollector(await connectNewWallet());
      set(id, IDLE);
    });
  }

  return {
    current,
    wallet: wallet.address,
    /** The phase as one artwork's panel sees it: its own purchase, or idle. */
    phaseOf: (id: string): PurchasePhase => (current?.id === id ? current.phase : IDLE),
    /** Another artwork's purchase is still going: this one's Buy waits. */
    busyElsewhere: (id: string) => Boolean(current && current.id !== id && inFlight(current.phase)),
    start,
    buyResale,
    continueWith,
    switchWallet,
    reset: (id: string) => setCurrent((now) => (now?.id === id ? null : now)),
  };
}
