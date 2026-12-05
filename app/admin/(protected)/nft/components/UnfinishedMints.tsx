"use client";

import { useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminCard } from "@/components/admin/AdminCard";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { useAdminSlice } from "@/hooks/useAdminData";
import { confirmMintDraft, discardMintDraft, finishMintDraft } from "@/lib/client/nft-admin-api";
import { explorerUrl } from "@/lib/nft/tezos-contracts";
import type { UnfinishedMint } from "@/lib/server/nft-drafts";

const STATE_LABEL: Record<string, string> = {
  built: "Not sent to the chain yet",
  submitted: "Sent, waiting for the chain",
  registered: "Registered, not saved",
};

/** Mints that stopped between the metadata and the save: finish one once the chain has it, or discard one that never reached it. */
export function UnfinishedMints({ setFeedback, ask }: { setFeedback: (feedback: AdminActionFeedbackState) => void; ask: AskConfirm }) {
  const [nft, setNft] = useAdminSlice("nft");
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!nft.unfinished.length) return null;

  const drop = (id: string) => setNft((current) => ({ ...current, unfinished: current.unfinished.filter((mint) => mint.id !== id) }));

  async function run(mint: UnfinishedMint, task: () => Promise<void>) {
    setBusyId(mint.id);
    try {
      await task();
    } catch (error) {
      setFeedback({ type: "err", text: error instanceof Error ? error.message : "Not done." });
    } finally {
      setBusyId(null);
    }
  }

  const finish = (mint: UnfinishedMint) =>
    run(mint, async () => {
      if (mint.state !== "registered") {
        setFeedback({ type: "info", text: "Checking the chain…", persist: true });
        const check = await confirmMintDraft(mint.id, null);
        if (check.state === "pending") return setFeedback({ type: "info", text: "Not final on the chain yet." });
        if (check.state !== "registered" && check.state !== "saved") return setFeedback({ type: "err", text: check.error ?? "The chain refused it." });
      }
      setFeedback({ type: "info", text: "Saving…", persist: true });
      const saved = await finishMintDraft(mint.id);
      drop(mint.id);
      setFeedback({ type: "ok", text: `“${saved.item.title}” saved.`, drawn: true });
    });

  const discard = (mint: UnfinishedMint) =>
    run(mint, async () => {
      const ok = await ask({
        heading: `Discard “${mint.title || "Untitled"}”?`,
        detail: "Its pinned files and site copy are deleted.",
        action: "Discard",
      });
      if (!ok) return;
      await discardMintDraft(mint.id, false);
      drop(mint.id);
      setFeedback({ type: "ok", text: "Mint discarded." });
    });

  return (
    <AdminCard title="Unfinished mints" focusId="unfinished">
      <ul className="divide-y px-5">
        {nft.unfinished.map((mint) => (
          <li key={mint.id} className="flex flex-wrap items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium wrap-anywhere">{mint.title || "Untitled"}</p>
              <p className="text-xs text-muted-foreground">
                {STATE_LABEL[mint.state] ?? mint.state}
                {mint.tokenId !== null ? ` · token #${mint.tokenId}` : ""}
                {mint.operationHash ? (
                  <>
                    {" · "}
                    <a href={explorerUrl(mint.operationHash)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                      operation
                    </a>
                  </>
                ) : null}
              </p>
            </div>
            <AdminButton size="sm" variant="solid" disabled={busyId !== null} onClick={() => void finish(mint)}>
              Finish
            </AdminButton>
            {mint.state !== "registered" ? (
              <AdminButton size="sm" variant="danger" disabled={busyId !== null} onClick={() => void discard(mint)}>
                Discard
              </AdminButton>
            ) : null}
          </li>
        ))}
      </ul>
    </AdminCard>
  );
}
