import { useEffect, useState } from "react";
import { useLatest } from "@/hooks/useLatest";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { refreshMintedToken, saveHistoryRecord } from "@/lib/client/nft-admin-api";
import type { ContractCall } from "@/lib/nft/contract-calls";
import type { TokenChainState } from "@/lib/nft/token-state";
import type { SavedMedia } from "../media-store";
import { runTokenAction } from "./token-action";
import { adminWallet, type AdminContract } from "./wallet-checks";

export type PanelDeps = {
  mediaId: string;
  /** The token as the site last read it: shown until the chain answers. */
  kept: TokenChainState | null;
  setBanner: (feedback: AdminActionFeedbackState) => void;
  keepSaved: (saved: SavedMedia, created: boolean) => void;
  ask: AskConfirm;
  confirmIdentity: () => Promise<boolean>;
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A minted artwork's token as the chain holds it, and the actions on it: one wallet approval each. */
export function useTokenPanel({ mediaId, kept, setBanner, keepSaved }: PanelDeps) {
  const [read, setChain] = useState<TokenChainState | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The editor hands a new keepSaved on every render; reading the latest keeps `read` stable.
  const keep = useLatest(keepSaved);

  useEffect(() => {
    let cancelled = false;
    refreshMintedToken(mediaId).then(
      (refreshed) => {
        if (cancelled) return;
        setChain(refreshed.chain);
        setReadError(null);
        keep.current(refreshed, false);
      },
      (error: unknown) => {
        if (!cancelled) setReadError(error instanceof Error ? error.message : "The chain could not be read.");
      }
    );
    return () => {
      cancelled = true;
    };
  }, [mediaId, keep]);

  /** Runs calls after the check that the wallet is the admin of each contract they call; `done` is the success message. */
  async function act(
    contract: AdminContract | AdminContract[],
    calls: ContractCall[],
    done: string,
    afterSent?: (hash: string) => Promise<void>
  ): Promise<boolean> {
    setBusy(true);
    try {
      setBanner({ type: "info", text: "Checking your wallet…" });
      const wallet = await adminWallet(contract);
      if (!wallet.ok) {
        setBanner(wallet.error ? { type: "err", text: wallet.error } : null);
        return false;
      }
      setBanner({ type: "info", text: "Waiting for your wallet…", persist: true });
      const result = await runTokenAction(mediaId, calls, {
        onAsking: (extra) => {
          if (extra) setBanner({ type: "info", text: `Waiting for your wallet… ${extra.asking}`, persist: true });
        },
        onSent: () => setBanner({ type: "info", text: "Waiting for the chain to confirm…", persist: true }),
      });
      if (!result.ok) {
        setBanner(result.cancelled ? null : { type: "err", text: result.unseen ? result.error : `Not done: ${result.error}` });
        return false;
      }
      setChain(result.refreshed.chain);
      keep.current(result.refreshed, false);
      if (afterSent) await afterSent(result.hash);
      setBanner({ type: "ok", text: result.along ? `${done} ${result.along}` : done, drawn: true });
      return true;
    } catch (error) {
      setBanner({ type: "err", text: error instanceof Error ? error.message : "Not done." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** A history record is kept on the site only once the chain shows it as this site's, final. */
  async function keepHistory(hash: string) {
    for (let tries = 0; tries < 40; tries += 1) {
      const reply = await saveHistoryRecord(mediaId, hash);
      if (reply.state === "saved" && reply.item && reply.listItem) return keep.current(reply as SavedMedia, false);
      await pause(3_000);
    }
    throw new Error("The record is on the chain, but the site couldn't confirm it yet.");
  }

  return { chain: read ?? kept, readError, busy, act, keepHistory };
}
