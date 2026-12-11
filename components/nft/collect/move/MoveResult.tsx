"use client";

import { Button } from "@/components/shared/Button";
import { ChainProgress, type ProgressStep } from "@/components/shared/chain-progress/ChainProgress";
import { FormStatus } from "@/components/shared/FormStatus";
import { explorerUrl } from "@/lib/nft/tezos-contracts";
import type { MovePhase, MoveStep } from "../useMoveStore";

const STEPS: ProgressStep[] = [
  { key: "wallet", label: "your wallet" },
  { key: "chain", label: "the chain" },
];
const TEXT: Record<MoveStep, string> = { wallet: "Waiting for your wallet…", chain: "Waiting for the chain to confirm…" };

const OUT = "underline underline-offset-4 hover:text-foreground";
const WIDE = "w-full justify-center";

function Operation({ hash }: { hash: string }) {
  return (
    <a href={explorerUrl(hash)} target="_blank" rel="noopener noreferrer" className={`text-xs text-muted-foreground ${OUT}`}>
      The operation on TzKT
    </a>
  );
}

/**
 * A send or a burn once it has left the form: its progress while it runs (it stays until the chain answers), then
 * how it went — the drawn tick, the chain's refusal in words, or a note that it was sent and isn't confirmed yet.
 * `onAgain` goes back to the form after a refusal; `onDone` closes the panel.
 */
export function MoveResult({ phase, onAgain, onDone }: { phase: Exclude<MovePhase, { kind: "idle" }>; onAgain: () => void; onDone: () => void }) {
  if (phase.kind === "busy") {
    return (
      <ChainProgress
        steps={STEPS}
        current={phase.step}
        text={TEXT[phase.step]}
        pool={phase.step === "wallet" ? "wallet" : "chain"}
        seed={phase.seed}
        blocks={phase.step === "chain" ? { level: null, head: phase.head, needed: 0 } : null}
      />
    );
  }
  if (phase.kind === "error") {
    return (
      <div className="space-y-3">
        <FormStatus status={{ type: "err", text: phase.text }} />
        <Button className={WIDE} onClick={onAgain}>
          Back
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {phase.kind === "done" ? (
        <FormStatus status={{ type: "ok", text: phase.text }} />
      ) : (
        <p role="status" aria-live="polite" className="text-sm">
          Sent. The chain hasn&apos;t confirmed it yet.
        </p>
      )}
      <Operation hash={phase.hash} />
      <Button className={WIDE} onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
