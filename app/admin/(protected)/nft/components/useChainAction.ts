"use client";

import { useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import type { AskConfirm, ConfirmQuestion } from "@/components/admin/choice-dialog/ConfirmDialog";
import { walletForAction } from "@/hooks/useTezosWallet";
import { followAdminOperation, OperationNotSeen } from "@/lib/client/nft-admin-api";
import { royaltiesAlong } from "@/lib/client/royalties-along";
import { sendCalls } from "@/lib/client/tezos-wallet";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { chainFailure } from "@/lib/nft/contract-errors";
import { shortWallet } from "@/lib/nft/tezos-contracts";

export type ChainRun = {
  question: ConfirmQuestion | null;
  calls: () => ContractCall[] | Promise<ContractCall[]>;
  done: string;
  /** The wallet that must sign it, when the step is shown whatever wallet is connected (an offer's Accept). */
  signer?: string;
  /** A step for an artwork (an offer, a send, a burn): royalties waiting to be sent on go along with it. */
  forArtwork?: boolean;
  /** Its question is answered yes: a window it was asked from can close, so the steps show on the page. */
  onStart?: () => void;
  /** Runs once the chain has applied it, before the done message (pausing all sales re-reads every artwork; a send
   * or burn re-reads its artworks, waiting on the operation's hash for TzKT to show it). */
  afterConfirmed?: (hash: string) => Promise<unknown>;
};

type Options = {
  reload: () => Promise<void>;
  setFeedback: (feedback: AdminActionFeedbackState) => void;
  ask: AskConfirm;
  /** The wallet the steps on screen were worked out for. */
  shownFor: string | null;
};

// TzKT indexes a block a few seconds after the node has it: read the contracts again once it has.
const INDEX_DELAY_MS = 4000;

/** One step on the contracts: asks first, checks the wallet is still the one the steps were shown for, sends, confirms. */
export function useChainAction({ reload, setFeedback, ask, shownFor }: Options) {
  const [busy, setBusy] = useState(false);

  async function run({ question, calls, done, signer, forArtwork, onStart, afterConfirmed }: ChainRun): Promise<boolean> {
    if (question && !(await ask(question))) return false;
    onStart?.();
    setBusy(true);
    try {
      const me = await walletForAction();
      if (!me) return false;
      if (signer && me !== signer) {
        setFeedback({ type: "err", text: `Not done: connect ${shortWallet(signer)}, this wallet can't sign it.` });
        return false;
      }
      if (!signer && me !== shownFor) {
        setFeedback({ type: "err", text: `Not done: the wallet is now ${shortWallet(me)}. Check the steps it can take, then try again.` });
        return false;
      }
      setFeedback({ type: "info", text: "Waiting for your wallet…", persist: true });
      const sent = await sendCalls(await calls(), {
        extra: forArtwork ? royaltiesAlong() : undefined,
        onAsking: (extra) => {
          if (extra) setFeedback({ type: "info", text: `Waiting for your wallet… ${extra.asking}`, persist: true });
        },
      });
      const said = sent.extra ? `${done} ${sent.extra.done}` : done;
      setFeedback({ type: "info", text: "Waiting for the chain to confirm…", persist: true });
      await followAdminOperation(sent.hash);
      if (afterConfirmed) setFeedback({ type: "info", text: "Updating the site…", persist: true });
      const followed = afterConfirmed ? await afterConfirmed(sent.hash).then(() => null, (error: unknown) => chainFailure(error).text) : null;
      await reload();
      window.setTimeout(() => void reload(), INDEX_DELAY_MS);
      setFeedback(followed ? { type: "err", text: `${said} The site didn't follow yet: ${followed}` } : { type: "ok", text: said, drawn: true });
      return true;
    } catch (error) {
      if (error instanceof OperationNotSeen) {
        setFeedback({ type: "err", text: error.message });
        return false;
      }
      const failure = chainFailure(error);
      setFeedback(failure.cancelled ? null : { type: "err", text: `Not done: ${failure.text}` });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, run };
}

export type ChainAction = ReturnType<typeof useChainAction>;
