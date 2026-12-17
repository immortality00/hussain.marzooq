import { priceText, type PurchaseLine, type PurchaseTerms } from "@/lib/nft/purchase";
import type { BuyStep } from "./BuyProgress";

// What the NFT page's purchase store holds for one artwork, and the words it shows (usePurchaseStore).

/**
 * A copy (or copies) of the artwork from the sale, its commercial rights for the wallet holding a 1/1, or copies
 * from a collector's listing on objkt (NFT3h).
 */
export type PurchaseWhat = { kind: "copy"; line: PurchaseLine } | { kind: "rights" } | { kind: "resale"; quantity: number };

export type PurchasePhase =
  | { kind: "idle" }
  /** Under way: the step, the seed that orders its lines, and — waiting for the chain — the latest block. `resale`:
   * a collector's listing is being bought, not the sale. */
  | { kind: "busy"; step: BuyStep; seed: number; head: number | null; resale: boolean }
  /** A wallet remembered from an earlier visit: shown before anything is sent with it. */
  | { kind: "choose-wallet"; address: string; pending: PurchaseWhat }
  /** The chain's terms moved since the page showed them: nothing was sent. */
  | { kind: "note"; text: string }
  | { kind: "error"; text: string }
  | { kind: "done"; hash: string; text: string }
  /** Sent, and TzKT hasn't shown it within the wait. */
  | { kind: "slow"; hash: string };

export const IDLE: PurchasePhase = { kind: "idle" };

/** Still going: the visitor waits on it (and the card shows it). */
export const inFlight = (phase: PurchasePhase) => phase.kind === "busy" || phase.kind === "choose-wallet";

/** What the window says once the chain shows the purchase applied. */
export function doneText(what: PurchaseWhat): string {
  if (what.kind === "rights") return "The commercial rights are yours.";
  return what.kind === "copy" && what.line.commercial ? "Collected, with its commercial rights." : "Collected. It's in your wallet.";
}

/** What moved in the commercial rights a holder is buying since the panel showed them; null when nothing did. */
export function rightsChange(seen: PurchaseTerms, now: PurchaseTerms): string | null {
  if (now.rightsPriceMutez === null) return "Its commercial rights aren't on sale right now.";
  if (now.rightsPriceMutez !== seen.rightsPriceMutez) return `Its commercial rights are now ${priceText(now.rightsPriceMutez)}.`;
  return null;
}
