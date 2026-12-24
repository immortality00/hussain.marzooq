import type { NftFocus } from "@/lib/admin-links";
import type { ChangeState } from "./wallet-changes";

// What on the contracts is under way and may need an answer: a wallet voted in or approved, a minter voted for. A
// standing objection alone changes nothing. Shown on the Collections page as it reads the chain; the alerts about it
// come from the watch.

/** A vote for an address, or a change both wallets approved. */
export function changePending(state: ChangeState): boolean {
  return state.kind === "approved" || (state.kind === "voting" && state.votes.some((vote) => vote.candidate !== null));
}

const WALLET_ROWS: readonly NftFocus[] = ["admin", "guardian", "payout"];

/** The section a row belongs to, for a link to a row the page doesn't show. */
export function sectionOf(focus: string): NftFocus | null {
  if (WALLET_ROWS.includes(focus as NftFocus)) return "wallets";
  if (focus === "collection" || focus === "minters" || focus === "sale" || focus === "offers-contract" || focus === "payout-contract") return "contracts";
  return null;
}
