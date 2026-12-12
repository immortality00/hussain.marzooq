"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { connectNewWallet, rememberedWallet, useTezosWallet } from "@/hooks/useTezosWallet";
import { readCollector, rememberCollector } from "@/lib/client/collector-wallet";
import { cartLinesOf, readCartText, subscribeCart, writeCart } from "@/lib/client/nft-cart";
import { followCart, readCart } from "@/lib/client/nft-public-api";
import { sendCalls } from "@/lib/client/tezos-wallet";
import { addToCart, buyable, changeLine, checkLine, removeFromCart, type CartLine, type LineCheck } from "@/lib/nft/cart";
import { chainFailure, refusedCallIndex } from "@/lib/nft/contract-errors";
import { newProgressSeed } from "@/lib/nft/progress-lines";
import { purchaseCalls, termsChange, type PurchaseLine, type PurchaseTerms } from "@/lib/nft/purchase";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { BuyStep } from "../BuyProgress";
import { boughtIn, itemTerms } from "../terms";

export type CartPhase =
  | { kind: "idle" }
  | { kind: "busy"; step: BuyStep; seed: number; head: number | null }
  /** A wallet remembered from an earlier visit: shown before anything is sent with it. */
  | { kind: "choose-wallet"; address: string }
  /** The chain's terms moved for some artworks (their notes say how): nothing was sent. */
  | { kind: "changed" }
  | { kind: "error"; text: string }
  | { kind: "done"; hash: string; bought: { id: string; title: string; href: string }[] }
  /** Sent, and TzKT hasn't shown it within the wait. */
  | { kind: "slow"; hash: string };

const IDLE: CartPhase = { kind: "idle" };

/** A line ready to send, with the terms it is sent on. */
type Ready = { id: string; title: string; href: string; purchase: PurchaseLine; terms: PurchaseTerms };

const noCart = () => null;

/** The cart as stored right now: edits read it here, so two in a row (or one from another tab) never undo each other. */
const storedLines = () => cartLinesOf(readCartText());

/**
 * Each cart line checked against what the page knows of its artwork now; `bought`: the copies the collector's
 * wallet has bought of each, by token id, when known (its limit per wallet counts them).
 */
export function cartChecks(
  lines: CartLine[],
  items: Map<string, PublicNftItem>,
  now: number,
  bought: Record<string, number> | null = null
): LineCheck[] {
  return lines.map((line) => {
    const item = items.get(line.id);
    return checkLine(line, item ? itemTerms(item, now, boughtIn(bought, item)) : null);
  });
}

export type CartStore = ReturnType<typeof useCartStore>;

/**
 * The NFT page's cart (NFT3g): its lines, kept in this browser (lib/client/nft-cart.ts); its window; and its
 * checkout, which collects every artwork that can be bought in one wallet approval — the listings re-read from
 * the chain first (anything changed is marked on its artwork, and nothing is sent), the wallet (a remembered one is
 * shown first), the contracts asked before the wallet opens (an artwork they'd refuse is named), one approval, then
 * TzKT's confirmation that every purchase applied. The group is all-or-nothing on the chain. `onFresh` receives each
 * artwork as the chain holds it; `onCollected` the buying wallet.
 */
export function useCartStore(onFresh: (item: PublicNftItem) => void, onCollected?: (wallet: string) => void) {
  const text = useSyncExternalStore(subscribeCart, readCartText, noCart);
  const lines = useMemo(() => cartLinesOf(text), [text]);
  const wallet = useTezosWallet({ restore: false });
  const [phase, setPhase] = useState<CartPhase>(IDLE);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const running = useRef(false);
  const job = useRef<{ ready: Ready[]; seed: number }>({ ready: [], seed: 0 });

  const busy = phase.kind === "busy" || phase.kind === "choose-wallet";
  const step = (next: BuyStep, head: number | null = null) => setPhase({ kind: "busy", step: next, seed: job.current.seed, head });

  /** Any change to the lines clears what a checkout said about them. */
  function edit(next: CartLine[]) {
    writeCart(next);
    setNotes({});
    setFull(false);
    if (!busy) setPhase(IDLE);
  }

  async function send(ready: Ready[]) {
    step("wallet");
    let buyer = "";
    const sent = await sendCalls((sender) => {
      buyer = sender;
      return purchaseCalls(ready.map(({ purchase, terms }) => ({ line: purchase, terms })), sender);
    });
    if (buyer) rememberCollector(buyer);
    step("chain");
    const ids = ready.map((line) => line.id);
    const follow = await followCart(ids, sent.hash, { onPending: (head) => step("chain", head) });
    if (follow.state === "confirmed") {
      follow.items.forEach(onFresh);
      writeCart(removeFromCart(storedLines(), ids));
      if (buyer) onCollected?.(buyer);
      return setPhase({ kind: "done", hash: sent.hash, bought: ready.map(({ id, title, href }) => ({ id, title, href })) });
    }
    if (follow.state === "timeout") return setPhase({ kind: "slow", hash: sent.hash });
    setPhase({ kind: "error", text: "Not bought: the chain refused it. Only the network fee was spent." });
  }

  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    try {
      await work();
    } catch (error) {
      const failure = chainFailure(error, "collector");
      if (failure.cancelled) return setPhase(IDLE);
      // The contracts would refuse one of the artworks: name it, and mark it.
      const index = refusedCallIndex(error);
      const refused = index === null ? undefined : job.current.ready[index];
      if (refused) setNotes({ [refused.id]: failure.text });
      setPhase({ kind: "error", text: refused ? `Not bought: “${refused.title}”: ${failure.text}` : `Not bought: ${failure.text}` });
    } finally {
      running.current = false;
    }
  }

  /**
   * Checks out every line that can be bought on the terms the window shows (`items`: the page's artworks;
   * `bought`: what the collector's wallet has bought of each, when known).
   */
  function checkout(items: Map<string, PublicNftItem>, bought: Record<string, number> | null = null) {
    if (running.current) return;
    job.current = { ready: [], seed: newProgressSeed() };
    setNotes({});
    return run(async () => {
      const seen = buyable(cartChecks(lines, items, Date.now(), bought));
      if (!seen.length) throw new Error("Nothing in the cart can be bought right now.");
      step("check");
      const ids = seen.map((check) => check.line.id);
      const reply = await readCart(ids, { wallet: wallet.address ?? readCollector() ?? undefined });
      if (reply.state !== "read") throw new Error("The site couldn't read the cart's artworks. Try again.");
      reply.items.forEach(onFresh);
      const fresh = new Map(reply.items.map((item) => [item.id, item]));
      const now = Date.now();
      const changed: Record<string, string> = {};
      const ready: Ready[] = [];
      for (const check of seen) {
        const item = fresh.get(check.line.id);
        const before = items.get(check.line.id);
        const terms = item ? itemTerms(item, now, boughtIn(reply.bought, item)) : null;
        const shown = before ? itemTerms(before, now, boughtIn(bought, before)) : null;
        const change = !terms || !shown ? "This artwork is no longer available." : termsChange(check.purchase, shown, terms);
        if (change) changed[check.line.id] = change;
        else if (item && terms) ready.push({ id: item.id, title: item.title, href: item.href, purchase: check.purchase, terms });
      }
      if (Object.keys(changed).length) {
        setNotes(changed);
        return setPhase({ kind: "changed" });
      }
      job.current = { ...job.current, ready };
      if (!wallet.address) {
        step("wallet");
        const remembered = await rememberedWallet();
        if (remembered) return setPhase({ kind: "choose-wallet", address: remembered });
        rememberCollector(await connectNewWallet());
      }
      await send(ready);
    });
  }

  /** Goes on with the remembered wallet shown, or with another one picked in the wallet's window. */
  function continueWith(another: boolean) {
    const ready = job.current.ready;
    if (phase.kind !== "choose-wallet" || !ready.length) return;
    return run(async () => {
      if (another) {
        step("wallet");
        rememberCollector(await connectNewWallet());
      }
      await send(ready);
    });
  }

  /** Lets the shown wallet go and picks another, with nothing bought. */
  function switchWallet() {
    job.current = { ready: [], seed: newProgressSeed() };
    return run(async () => {
      step("wallet");
      rememberCollector(await connectNewWallet());
      setPhase(IDLE);
    });
  }

  const has = (id: string) => lines.some((line) => line.id === id);

  /** Adds an artwork (or makes its line this choice); a full cart opens its window to say so. */
  function add(line: CartLine, { show = false }: { show?: boolean } = {}) {
    if (busy) return;
    const result = addToCart(storedLines(), line);
    if (!result.added) {
      setFull(true);
      setOpen(true);
      return;
    }
    edit(result.lines);
    if (show) setOpen(true);
  }

  return {
    lines,
    count: lines.length,
    has,
    phase,
    notes,
    busy,
    /** An artwork was refused because the cart holds the most it can. */
    full,
    wallet: wallet.address,
    open,
    openWindow: () => setOpen(true),
    /** Closing the window keeps a checkout going; a finished one's message is let go. */
    closeWindow: () => {
      setOpen(false);
      setFull(false);
      if (!busy) setPhase(IDLE);
    },
    add,
    /** The card's Buy: into the cart (as it is, when already there), and the cart opens to check out. */
    buyNow: (line: CartLine) => (has(line.id) ? setOpen(true) : add(line, { show: true })),
    remove: (id: string) => !busy && edit(removeFromCart(storedLines(), [id])),
    change: (id: string, patch: Partial<Pick<CartLine, "quantity" | "commercial">>) => !busy && edit(changeLine(storedLines(), id, patch)),
    checkout,
    continueWith,
    switchWallet,
  };
}
