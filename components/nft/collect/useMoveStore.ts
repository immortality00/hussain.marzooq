"use client";

import { useRef, useState } from "react";
import { connectNewWallet, rememberedWallet, sendFromWallet, useTezosWallet } from "@/hooks/useTezosWallet";
import { rememberCollector } from "@/lib/client/collector-wallet";
import { followOperation, ListingRefused, readMarketOffer } from "@/lib/client/nft-public-api";
import {
  acceptMarketOfferCalls,
  acceptOfferCalls,
  burnCall,
  offerCall,
  returnExpiredCall,
  transferCall,
  withdrawOfferCall,
  type ContractCall,
} from "@/lib/nft/contract-calls";
import { chainFailure, SiteRefusal } from "@/lib/nft/contract-errors";
import { mutezToTez } from "@/lib/nft/mint-fields";
import { objktOffer, type ListedOffer } from "@/lib/nft/market-offers";
import { offerExpiry } from "@/lib/nft/offers";
import { newProgressSeed } from "@/lib/nft/progress-lines";
import { shortWallet } from "@/lib/nft/tezos-contracts";
import type { PublicNftItem } from "@/lib/server/public-nfts";

/**
 * What a collector does with an artwork beyond buying it, one wallet approval each: copies sent to an address (already
 * checked: verifyRecipient) or burned (NFT3f); an offer made, withdrawn by its maker, returned once expired, or
 * accepted by a holder for their own copy (NFT3i), one made on objkt included (NFT3k).
 */
export type MoveWhat =
  | { kind: "send"; to: string; amount: number }
  | { kind: "burn"; amount: number }
  | { kind: "offer"; amountMutez: number; days: number }
  | { kind: "withdraw"; offerId: number }
  | { kind: "return"; offerIds: number[] }
  | { kind: "accept"; offer: ListedOffer };

export type MoveStep = "wallet" | "chain";

export type MoveKind = MoveWhat["kind"];

/** Every phase but idle names what it is about (the window reopened mid-way shows the right panel). */
export type MovePhase =
  | { kind: "idle" }
  /** Under way: the step, the seed that orders its lines, and — waiting for the chain — the latest block. */
  | { kind: "busy"; what: MoveKind; step: MoveStep; seed: number; head: number | null }
  | { kind: "error"; what: MoveKind; text: string }
  | { kind: "done"; what: MoveKind; hash: string; text: string }
  /** Sent, and TzKT hasn't shown it within the wait. */
  | { kind: "slow"; what: MoveKind; hash: string };

const IDLE: MovePhase = { kind: "idle" };

// The start of a failure's sentence ("Not sent: the chain refused it…").
const NOT_DONE: Record<MoveKind, string> = {
  send: "Not sent",
  burn: "Not burned",
  offer: "Offer not made",
  withdraw: "Not withdrawn",
  return: "Not returned",
  accept: "Not accepted",
};

/** What is going through, for the panels that wait for it. */
const UNDER_WAY: Record<MoveKind, string> = {
  send: "A send",
  burn: "A burn",
  offer: "An offer",
  withdraw: "A withdrawal",
  return: "A return",
  accept: "A sale",
};

function doneText(what: MoveWhat): string {
  switch (what.kind) {
    case "send":
      return `Sent to ${shortWallet(what.to)}.`;
    case "burn":
      return what.amount === 1 ? "Burned." : `${what.amount} copies burned.`;
    case "offer":
      return "Offer made. Your tez waits on the offers contract until it is accepted or declined. You can withdraw it at any time, and take it back once it expires.";
    case "withdraw":
      return "Offer withdrawn. The tez is back in your wallet.";
    case "return":
      return "The tez is back in your wallet.";
    case "accept":
      return `Sold to ${shortWallet(what.offer.maker)}. ${mutezToTez(what.offer.share?.restMutez ?? 0)} ${what.offer.currency} is in your wallet.`;
  }
}

// Who must sign: the copies' holder (send, burn, accept), the offer's maker (withdraw, and the return the window offers
// its maker once the offer has expired), or any wallet (offer).
const WHO: Partial<Record<MoveKind, string>> = {
  send: "it holds the copies",
  burn: "it holds the copies",
  accept: "it holds the copy",
  withdraw: "it made the offer",
  return: "it made the offer",
};

/** The wallet that will sign: `signer` when one must (a different one is never used), else the connected one. */
async function signingWallet(connected: string | null, signer: string | null, kind: MoveKind): Promise<string> {
  const active = connected ?? (await rememberedWallet());
  if (!signer) return active ?? (await connectNewWallet());
  if (active === signer) return active;
  const picked = await connectNewWallet();
  if (picked !== signer) throw new Error(`Connect ${shortWallet(signer)}: ${WHO[kind]}.`);
  return picked;
}

function callsFor(what: MoveWhat, tokenId: number, sender: string): ContractCall[] {
  const copies = [{ tokenId, amount: "amount" in what ? what.amount : 1 }];
  switch (what.kind) {
    case "send":
      return [transferCall(sender, what.to, copies)];
    case "burn":
      return [burnCall(sender, copies)];
    case "offer":
      return [offerCall(tokenId, offerExpiry(what.days, new Date()), what.amountMutez)];
    case "withdraw":
      return [withdrawOfferCall(what.offerId)];
    case "return":
      return [returnExpiredCall(what.offerIds)];
    case "accept":
      return (what.offer.on === "objkt" ? acceptMarketOfferCalls : acceptOfferCalls)(sender, tokenId, what.offer.id);
  }
}

/** An offer made on objkt is read again from its marketplace before the wallet opens: it can have ended, or its maker's
 * oXTZ be gone, and what it pays must be what the panel said. */
async function checkMarketOffer(itemId: string, offer: ListedOffer) {
  const now = objktOffer(await readMarketOffer(itemId, offer.id));
  if (now.currency !== offer.currency || now.share?.restMutez !== offer.share?.restMutez) {
    throw new SiteRefusal("What the offer pays has changed. Close this and open it again.");
  }
}

export type MoveStore = ReturnType<typeof useMoveStore>;

/**
 * The NFT page's sends, burns and offers, one at a time, kept above the window like purchases (closing it never loses
 * one): the wallet that must sign, the contract asked before the wallet opens, one approval, then TzKT's confirmation. `onFresh` receives the artwork as the chain holds it; `onMoved` follows a
 * confirmed one (the wallet's copies are read again).
 */
export function useMoveStore(onFresh: (item: PublicNftItem) => void, onMoved?: () => void) {
  const wallet = useTezosWallet({ restore: false });
  const [current, setCurrent] = useState<{ id: string; phase: MovePhase } | null>(null);
  const running = useRef(false);

  const set = (id: string, phase: MovePhase) => setCurrent({ id, phase });

  /** `signer`: the wallet that must sign (the holder, or the offer's maker); null when any wallet can. */
  async function start(item: PublicNftItem, what: MoveWhat, signer: string | null) {
    const tokenId = item.token?.tokenId;
    if (running.current || tokenId === undefined) return;
    running.current = true;
    const seed = newProgressSeed();
    const step = (next: MoveStep, head: number | null = null) => set(item.id, { kind: "busy", what: what.kind, step: next, seed, head });
    try {
      step("wallet");
      if (what.kind === "accept" && what.offer.on === "objkt") await checkMarketOffer(item.id, what.offer);
      await signingWallet(wallet.address, signer, what.kind);
      let signed = "";
      const sent = await sendFromWallet((sender) => {
        if (signer && sender !== signer) throw new Error(`Switch your wallet to ${shortWallet(signer)}: ${WHO[what.kind]}.`);
        signed = sender;
        return callsFor(what, tokenId, sender);
      });
      // The maker's offers show their Withdraw on a return visit: the wallet that made it is the one remembered.
      if (what.kind === "offer" && signed) rememberCollector(signed);
      step("chain");
      const follow = await followOperation(item.id, sent.hash, { onPending: (head) => step("chain", head) });
      if (follow.state === "confirmed") {
        onFresh(follow.item);
        onMoved?.();
        return set(item.id, { kind: "done", what: what.kind, hash: sent.hash, text: doneText(what) });
      }
      if (follow.state === "timeout") return set(item.id, { kind: "slow", what: what.kind, hash: sent.hash });
      set(item.id, { kind: "error", what: what.kind, text: `${NOT_DONE[what.kind]}: the chain refused it. Only the network fee was spent.` });
    } catch (error) {
      // It comes with the artwork's offers as they stand now: the one that ended leaves the page.
      if (error instanceof ListingRefused) onFresh(error.item);
      const failure = chainFailure(error, "collector");
      set(item.id, failure.cancelled ? IDLE : { kind: "error", what: what.kind, text: `${NOT_DONE[what.kind]}: ${failure.text}` });
    } finally {
      running.current = false;
    }
  }

  const busy = current?.phase.kind === "busy";
  return {
    current,
    /** A send, burn or offer is going through (any artwork): purchases and other moves wait. */
    busy,
    /** What it is, in words ("An offer"); empty when nothing is. */
    busyWith: current?.phase.kind === "busy" ? UNDER_WAY[current.phase.what] : "",
    /** The phase as one artwork's panel sees it: its own move, or idle. */
    phaseOf: (id: string): MovePhase => (current?.id === id ? current.phase : IDLE),
    start,
    reset: (id: string) => setCurrent((now) => (now?.id === id ? null : now)),
  };
}
