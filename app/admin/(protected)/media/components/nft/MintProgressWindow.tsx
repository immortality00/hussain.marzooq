"use client";

import { useEffect, useMemo } from "react";
import { ChainProgress, type ChainBlocks } from "@/components/shared/chain-progress/ChainProgress";
import { ModalPortal } from "@/components/shared/ModalPortal";
import { FINAL_DEPTH } from "@/lib/nft/tezos-contracts";
import { MINT_STEP_LINES, MINT_STEP_TEXT, mintTrack } from "../../lib/mint/mint-steps";
import type { MintProgress } from "../../lib/mint/useMintSave";

/**
 * A mint while it runs (Hussain, NFT3c Gate 2: "it should stay on screen .. until the process finish and the
 * confirmation comes"): the artwork, the steps, the real figures — the original's upload, then the blocks
 * toward a final registration — and a line under them that changes. Nothing closes it: it ends with the mint
 * (every step has its own time limit), and the message bar then says how it went.
 */
export function MintProgressWindow({ progress }: { progress: MintProgress | null }) {
  return progress ? <MintWindow progress={progress} /> : null;
}

function MintWindow({ progress }: { progress: MintProgress }) {
  const preview = useMemo(() => URL.createObjectURL(progress.file), [progress.file]);
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);

  const { detail, step } = progress;
  const percent = detail?.kind === "upload" && step === "ipfs" ? `${detail.percent}% of the original uploaded` : null;
  const blocks: ChainBlocks | null =
    step !== "chain"
      ? null
      : detail?.kind === "blocks"
        ? { level: detail.level, head: detail.head, needed: FINAL_DEPTH }
        : { level: null, head: null, needed: FINAL_DEPTH };

  return (
    <ModalPortal
      onClose={() => undefined}
      closeOnEscape={false}
      label={`Minting “${progress.title}”`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
    >
      <div className="w-full max-w-md rounded-[2rem] border bg-card p-5 shadow-lg sm:p-6">
        <div className="flex items-center gap-4">
          <div className="size-20 shrink-0 overflow-hidden rounded-2xl border bg-muted">
            {progress.file.type.startsWith("video/") ? (
              <video className="size-full object-cover" src={preview} muted playsInline autoPlay loop />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- a local file the browser holds, not a site image
              <img src={preview} alt="" className="size-full object-cover" />
            )}
          </div>
          <h2 className="min-w-0 text-lg font-semibold leading-snug wrap-anywhere">Minting “{progress.title}”</h2>
        </div>
        <ChainProgress
          className="mt-5"
          steps={mintTrack(progress.listed)}
          current={step}
          text={MINT_STEP_TEXT[step]}
          pool={MINT_STEP_LINES[step]}
          seed={progress.seed}
          detail={percent}
          blocks={blocks}
        />
      </div>
    </ModalPortal>
  );
}
