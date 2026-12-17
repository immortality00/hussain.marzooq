import { FormStatus } from "@/components/shared/FormStatus";
import { explorerUrl } from "@/lib/nft/tezos-contracts";
import type { PurchasePhase } from "./purchase-phase";

const OUT = "underline underline-offset-4 hover:text-foreground";

function Out({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={OUT}>
      {children}
    </a>
  );
}

/**
 * How a purchase went, above the buttons (the house place for a form's message): a change in the sale, a refusal
 * in words, or — once TzKT shows it applied — the drawn tick with the operation and the token's objkt page.
 * While it runs, the panel shows its progress instead (ChainProgress).
 */
export function PurchaseStatus({ phase, objktUrl }: { phase: PurchasePhase; objktUrl: string | null }) {
  switch (phase.kind) {
    case "note":
      return (
        <p role="status" aria-live="polite" className="text-sm">
          {phase.text}
        </p>
      );
    case "error":
      return <FormStatus status={{ type: "err", text: phase.text }} />;
    case "done":
      return (
        <div className="space-y-2">
          <FormStatus status={{ type: "ok", text: phase.text }} />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <Out href={explorerUrl(phase.hash)}>The operation on TzKT</Out>
            {objktUrl ? <Out href={objktUrl}>objkt</Out> : null}
          </div>
        </div>
      );
    case "slow":
      return (
        <p role="status" aria-live="polite" className="text-sm">
          Sent. The chain hasn&apos;t confirmed it yet. <Out href={explorerUrl(phase.hash)}>The operation on TzKT</Out>
        </p>
      );
    default:
      return null;
  }
}
