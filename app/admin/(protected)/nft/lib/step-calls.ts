import { controlVoteCalls, minterCall, payoutVoteCall, type ContractCall } from "@/lib/nft/contract-calls";
import type { MinterStep, RoleStep, WalletRole } from "./wallet-changes";

// The contract calls behind each step. An objection and a taken-back vote are the same call (cancel_*):
// the wallet's vote becomes a vote for nobody.

/** `candidate` for a vote; `publicKey` (the connected wallet's own) when a new payout wallet takes over. */
export function roleCalls(role: WalletRole, step: RoleStep, candidate: string, publicKey: string | null): ContractCall[] {
  const action = step.kind === "accept" ? "accept" : step.kind === "object" || step.kind === "withdraw" ? "cancel" : "propose";
  if (role === "payout") return [payoutVoteCall(action, action === "propose" ? candidate : action === "accept" ? publicKey : null)];
  return controlVoteCalls(role, action, action === "propose" ? candidate : null);
}

export function minterCalls(step: MinterStep | { kind: "change" } | { kind: "remove" }, minter: string): ContractCall[] {
  const action =
    step.kind === "confirm" ? "confirm" : step.kind === "remove" ? "remove" : step.kind === "object" || step.kind === "withdraw" ? "cancel" : "propose";
  return [minterCall(action, minter)];
}
