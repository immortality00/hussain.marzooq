"use client";

import { useRef, useState } from "react";
import { connectNewWallet, rememberedWallet, useTezosWallet } from "@/hooks/useTezosWallet";
import { followOperation } from "@/lib/client/nft-public-api";
import { sendCalls } from "@/lib/client/tezos-wallet";
import { burnCall, transferCall } from "@/lib/nft/contract-calls";
import { chainFailure } from "@/lib/nft/contract-errors";
import { newProgressSeed } from "@/lib/nft/progress-lines";
import { shortWallet } from "@/lib/nft/tezos-contracts";
import type { PublicNftItem } from "@/lib/server/public-nfts";

/** Copies of the artwork sent to an address (already checked: verifyRecipient), or burned. */
export type MoveWhat = { kind: "send"; to: string; amount: number } | { kind: "burn"; amount: number };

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

const VERB = { send: "sent", burn: "burned" } as const;

function doneText(what: MoveWhat): string {
  if (what.kind === "send") return `Sent to ${shortWallet(what.to)}.`;
  return what.amount === 1 ? "Burned." : `${what.amount} copies burned.`;
}

/** The wallet that will sign, which must be the one holding the copies: a different one is never used. */
async function holderWallet(connected: string | null, holder: string): Promise<string> {
  const active = connected ?? (await rememberedWallet());
  if (active === holder) return active;
  const picked = await connectNewWallet();
  if (picked !== holder) throw new Error(`Connect ${shortWallet(holder)}: it holds the copies.`);
  return picked;
}

export type MoveStore = ReturnType<typeof useMoveStore>;

/**
 * The NFT page's sends and burns of a collector's own copies, one at a time, kept above the window like purchases
 * (closing it never loses one): the wallet holding the copies, the contract asked before the wallet opens, one
 * approval, then TzKT's confirmation. `onFresh` receives the artwork as the chain holds it; `onMoved` follows a
 * confirmed one (the wallet's copies are read again).
 */
export function useMoveStore(onFresh: (item: PublicNftItem) => void, onMoved?: () => void) {
  const wallet = useTezosWallet({ restore: false });
  const [current, setCurrent] = useState<{ id: string; phase: MovePhase } | null>(null);
  const running = useRef(false);

  const set = (id: string, phase: MovePhase) => setCurrent({ id, phase });

  async function start(item: PublicNftItem, what: MoveWhat, holder: string) {
    const tokenId = item.token?.tokenId;
    if (running.current || tokenId === undefined) return;
    running.current = true;
    const seed = newProgressSeed();
    const step = (next: MoveStep, head: number | null = null) => set(item.id, { kind: "busy", what: what.kind, step: next, seed, head });
    try {
      step("wallet");
      await holderWallet(wallet.address, holder);
      const copies = [{ tokenId, amount: what.amount }];
      const sent = await sendCalls((sender) => {
        if (sender !== holder) throw new Error(`Switch your wallet to ${shortWallet(holder)}: it holds the copies.`);
        return [what.kind === "send" ? transferCall(sender, what.to, copies) : burnCall(sender, copies)];
      });
      step("chain");
      const follow = await followOperation(item.id, sent.hash, { onPending: (head) => step("chain", head) });
      if (follow.state === "confirmed") {
        onFresh(follow.item);
        onMoved?.();
        return set(item.id, { kind: "done", what: what.kind, hash: sent.hash, text: doneText(what) });
      }
      if (follow.state === "timeout") return set(item.id, { kind: "slow", what: what.kind, hash: sent.hash });
      set(item.id, { kind: "error", what: what.kind, text: `Not ${VERB[what.kind]}: the chain refused it. Only the network fee was spent.` });
    } catch (error) {
      const failure = chainFailure(error, "collector");
      set(item.id, failure.cancelled ? IDLE : { kind: "error", what: what.kind, text: `Not ${VERB[what.kind]}: ${failure.text}` });
    } finally {
      running.current = false;
    }
  }

  const busy = current?.phase.kind === "busy";
  return {
    current,
    /** A send or a burn is going through (any artwork): purchases and other moves wait. */
    busy,
    /** The phase as one artwork's panel sees it: its own send or burn, or idle. */
    phaseOf: (id: string): MovePhase => (current?.id === id ? current.phase : IDLE),
    start,
    reset: (id: string) => setCurrent((now) => (now?.id === id ? null : now)),
  };
}
