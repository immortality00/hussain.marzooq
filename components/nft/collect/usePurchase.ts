"use client";

import { useRef, useState } from "react";
import { connectNewWallet, rememberedWallet, useTezosWallet } from "@/hooks/useTezosWallet";
import { rememberCollector } from "@/lib/client/collector-wallet";
import { followOperation, readListing } from "@/lib/client/nft-public-api";
import { sendCalls } from "@/lib/client/tezos-wallet";
import { chainFailure } from "@/lib/nft/contract-errors";
import { newProgressSeed } from "@/lib/nft/progress-lines";
import { priceText, purchaseCalls, rightsCall, termsChange, type PurchaseLine, type PurchaseTerms } from "@/lib/nft/purchase";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { itemTerms } from "./terms";

/** A copy (or copies) of the artwork, or — for the wallet holding a 1/1 — its commercial rights. */
export type PurchaseWhat = { kind: "copy"; line: PurchaseLine } | { kind: "rights" };

/** The steps a purchase shows while it runs (ChainProgress): the sale re-read, the wallet, the chain. */
export type BuyStep = "check" | "wallet" | "chain";

export type PurchasePhase =
  | { kind: "idle" }
  /** Under way: the step, the seed that orders its lines, and — waiting for the chain — the latest block. */
  | { kind: "busy"; step: BuyStep; seed: number; head: number | null }
  /** A wallet remembered from an earlier visit: shown before anything is sent with it. */
  | { kind: "choose-wallet"; address: string; pending: PurchaseWhat }
  /** The chain's terms moved since the page showed them: nothing was sent. */
  | { kind: "note"; text: string }
  | { kind: "error"; text: string }
  | { kind: "done"; hash: string; text: string }
  /** Sent, and TzKT hasn't shown it within the wait. */
  | { kind: "slow"; hash: string };

const IDLE: PurchasePhase = { kind: "idle" };

/** Still going: the visitor waits on it (and the card shows it). */
export const inFlight = (phase: PurchasePhase) => phase.kind === "busy" || phase.kind === "choose-wallet";

function doneText(what: PurchaseWhat): string {
  if (what.kind === "rights") return "The commercial rights are yours.";
  return what.line.commercial ? "Collected, with its commercial rights." : "Collected. It's in your wallet.";
}

function rightsChange(seen: PurchaseTerms, now: PurchaseTerms): string | null {
  if (now.rightsPriceMutez === null) return "Its commercial rights aren't on sale right now.";
  if (now.rightsPriceMutez !== seen.rightsPriceMutez) return `Its commercial rights are now ${priceText(now.rightsPriceMutez)}.`;
  return null;
}

export type PurchaseStore = ReturnType<typeof usePurchaseStore>;

/**
 * The NFT page's purchases, one at a time, kept above the window so closing it — or stepping to another
 * artwork — never loses one: the sale re-read from the chain (anything changed is said, and nothing is sent),
 * the wallet (a remembered one is shown first), the contract asked before the wallet opens, one approval, then
 * TzKT's confirmation. `onFresh` receives the artwork as the chain holds it; `onCollected` the buying wallet.
 */
export function usePurchaseStore(onFresh: (item: PublicNftItem) => void, onCollected?: (wallet: string) => void) {
  const wallet = useTezosWallet({ restore: false });
  const [current, setCurrent] = useState<{ id: string; phase: PurchasePhase } | null>(null);
  const running = useRef(false);
  const job = useRef<{ terms: PurchaseTerms | null; seed: number } | null>(null);

  const set = (id: string, phase: PurchasePhase) => setCurrent({ id, phase });
  const step = (id: string, next: BuyStep, head: number | null = null) =>
    set(id, { kind: "busy", step: next, seed: job.current?.seed ?? 0, head });

  async function send(id: string, what: PurchaseWhat, terms: PurchaseTerms) {
    step(id, "wallet");
    let buyer = "";
    const sent = await sendCalls((sender) => {
      buyer = sender;
      return what.kind === "copy" ? purchaseCalls([{ line: what.line, terms }], sender) : [rightsCall(terms)];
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
      const failure = chainFailure(error, "collector");
      set(id, failure.cancelled ? IDLE : { kind: "error", text: `Not bought: ${failure.text}` });
    } finally {
      running.current = false;
    }
  }

  /** Starts a purchase of `item` on the terms its panel showed (`seen`). */
  function start(item: PublicNftItem, what: PurchaseWhat, seen: PurchaseTerms) {
    if (running.current) return;
    job.current = { terms: null, seed: newProgressSeed() };
    return run(item.id, async () => {
      step(item.id, "check");
      const reply = await readListing(item.id);
      if (reply.state !== "read") throw new Error("The site couldn't read the artwork. Try again.");
      onFresh(reply.item);
      const now = itemTerms(reply.item, Date.now());
      if (!now) return set(item.id, { kind: "error", text: "This artwork isn't sold here." });
      job.current = { terms: now, seed: job.current?.seed ?? newProgressSeed() };
      const change = what.kind === "copy" ? termsChange(what.line, seen, now) : rightsChange(seen, now);
      if (change) return set(item.id, { kind: "note", text: change });
      if (!wallet.address) {
        step(item.id, "wallet");
        const remembered = await rememberedWallet();
        if (remembered) return set(item.id, { kind: "choose-wallet", address: remembered, pending: what });
        rememberCollector(await connectNewWallet());
      }
      await send(item.id, what, now);
    });
  }

  /** Goes on with the remembered wallet shown, or with another one picked in the wallet's window. */
  function continueWith(another: boolean) {
    const phase = current?.phase;
    const ready = job.current;
    if (!current || phase?.kind !== "choose-wallet" || !ready?.terms) return;
    const { id } = current;
    const terms = ready.terms;
    return run(id, async () => {
      if (another) {
        step(id, "wallet");
        rememberCollector(await connectNewWallet());
      }
      await send(id, phase.pending, terms);
    });
  }

  /** Lets the shown wallet go and picks another, with nothing bought. */
  function switchWallet(id: string) {
    job.current = { terms: null, seed: newProgressSeed() };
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
    continueWith,
    switchWallet,
    reset: (id: string) => setCurrent((now) => (now?.id === id ? null : now)),
  };
}
