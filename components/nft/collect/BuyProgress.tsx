import { ChainProgress, type ProgressStep } from "@/components/shared/chain-progress/ChainProgress";
import type { LinePool } from "@/lib/nft/progress-lines";

/** The steps a purchase shows while it runs: the sale re-read, the wallet, the chain. */
export type BuyStep = "check" | "wallet" | "chain";

const BUY_STEPS: ProgressStep[] = [
  { key: "check", label: "the sale" },
  { key: "wallet", label: "your wallet" },
  { key: "chain", label: "the chain" },
];
const BUY_TEXT: Record<BuyStep, string> = {
  check: "Checking the sale…",
  wallet: "Waiting for your wallet…",
  chain: "Waiting for the chain to confirm…",
};
const BUY_LINES: Record<BuyStep, LinePool> = { check: "check", wallet: "wallet", chain: "deliver" };

/** A purchase — one artwork's or the cart's — while it runs: it stays until the chain answers. */
export function BuyProgress({ step, seed, head }: { step: BuyStep; seed: number; head: number | null }) {
  return (
    <ChainProgress
      steps={BUY_STEPS}
      current={step}
      text={BUY_TEXT[step]}
      pool={BUY_LINES[step]}
      seed={seed}
      blocks={step === "chain" ? { level: null, head, needed: 0 } : null}
    />
  );
}
