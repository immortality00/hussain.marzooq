import { isContractAddress, isWalletAddress } from "@/lib/nft/tezos-contracts";
import type { Approval, ContractsState, ControlState, Votes } from "@/lib/server/nft-contracts-state";

// Who controls the collection, and the changes under way, read the way the contracts decide them
// (hussain-nft-contracts, tezos/contracts/control.py and minters.py). A wallet's vote counts for 9 days
// in its epoch. Both wallets voting for the same address approve it at once (7 days to complete; a
// minter is added at once). One wallet's vote alone is ready 48 hours later, while the other wallet's
// vote doesn't count. An objection is a vote for nobody: while it counts, nothing passes alone.

export const READY_ALONE_MS = 172_800_000;
export const VOTE_LIFE_MS = 777_600_000;

export type Voter = "admin" | "guardian";
export type WalletRole = "admin" | "guardian" | "payout";

export type StandingVote = { by: Voter; candidate: string | null; at: string; lapses: string };
export type Ready = { candidate: string; from: string; until: string };

export type ChangeState =
  | { kind: "idle" }
  | { kind: "approved"; candidate: string; until: string }
  | { kind: "voting"; votes: StandingVote[]; ready: Ready | null };

const iso = (ms: number) => new Date(ms).toISOString();

export function changeState(votes: Votes, approved: Approval | null, epoch: number, now: number): ChangeState {
  if (approved && approved.epoch === epoch && Date.parse(approved.until) > now) {
    return { kind: "approved", candidate: approved.candidate, until: approved.until };
  }
  const standing: StandingVote[] = [];
  for (const [by, vote] of [["admin", votes.byAdmin], ["guardian", votes.byGuardian]] as const) {
    const at = vote && vote.epoch === epoch ? Date.parse(vote.at) : NaN;
    if (vote && at + VOTE_LIFE_MS > now) standing.push({ by, candidate: vote.candidate, at: vote.at, lapses: iso(at + VOTE_LIFE_MS) });
  }
  if (standing.length === 0) return { kind: "idle" };
  const [only] = standing;
  const ready =
    standing.length === 1 && only.candidate
      ? { candidate: only.candidate, from: iso(Date.parse(only.at) + READY_ALONE_MS), until: only.lapses }
      : null;
  return { kind: "voting", votes: standing, ready };
}

export const isReadyNow = (ready: Ready | null, now: number): ready is Ready => Boolean(ready && Date.parse(ready.from) <= now);

export type RoleView = {
  role: WalletRole;
  holder: string;
  /** The two wallets that vote on this role's changes. */
  admin: string;
  guardian: string;
  state: ChangeState;
  /** The four contracts don't agree (a call made outside the site): each one's own holder and state. */
  split: { name: string; holder: string; state: ChangeState }[] | null;
};

export function roleViews(contracts: ContractsState, now: number): RoleView[] {
  const controls: [string, ControlState][] = [
    ["Collection", contracts.collection],
    ["Sale", contracts.sale],
    ["Payout", contracts.payout],
    ["Offers", contracts.offers],
  ];
  const views: RoleView[] = (["admin", "guardian"] as const).map((role) => {
    const each = controls.map(([name, c]) => ({
      name,
      holder: role === "admin" ? c.administrator : c.guardian,
      voters: [c.administrator, c.guardian],
      state:
        role === "admin"
          ? changeState(c.adminVotes, c.adminApproved, c.epoch, now)
          : changeState(c.guardianVotes, c.guardianApproved, c.epoch, now),
    }));
    const [first] = each;
    const key = (entry: (typeof each)[number]) => JSON.stringify([entry.holder, entry.voters, entry.state]);
    const inStep = each.every((entry) => key(entry) === key(first));
    return {
      role,
      holder: first.holder,
      admin: first.voters[0],
      guardian: first.voters[1],
      state: first.state,
      split: inStep ? null : each.map(({ name, holder, state }) => ({ name, holder, state })),
    };
  });
  const payout = contracts.payout;
  views.push({
    role: "payout",
    holder: payout.wallet,
    admin: payout.administrator,
    guardian: payout.guardian,
    state: changeState(payout.payoutVotes, payout.payoutApproved, payout.epoch, now),
    split: null,
  });
  return views;
}

export function voterOf(voters: { admin: string; guardian: string }, me: string | null): Voter | null {
  if (!me) return null;
  return me === voters.admin ? "admin" : me === voters.guardian ? "guardian" : null;
}

/** What one wallet's next vote can be: vote for the other wallet's choice too, object, or take its own vote back. */
export type VoteStep = { kind: "agree"; candidate: string } | { kind: "object" } | { kind: "withdraw" };

function voteSteps(votes: StandingVote[], voter: Voter): VoteStep[] {
  const mine = votes.find((vote) => vote.by === voter);
  const other = votes.find((vote) => vote.by !== voter);
  const steps: VoteStep[] = [];
  if (other?.candidate && mine?.candidate !== other.candidate) steps.push({ kind: "agree", candidate: other.candidate });
  if (mine?.candidate) steps.push({ kind: "withdraw" });
  else if (other?.candidate && !mine) steps.push({ kind: "object" });
  return steps;
}

export type RoleStep = VoteStep | { kind: "accept" } | { kind: "change" };

/** The steps the connected wallet can take on a role, in the order they show; none without a wallet. */
export function roleSteps(view: RoleView, me: string | null, now: number): RoleStep[] {
  if (!me) return [];
  const { state } = view;
  // An approved change can't be voted on any more: only its wallet completes it.
  if (state.kind === "approved") return state.candidate === me ? [{ kind: "accept" }] : [];
  const voter = voterOf(view, me);
  const steps: RoleStep[] = [];
  if (state.kind === "voting") {
    if (isReadyNow(state.ready, now) && state.ready.candidate === me) steps.push({ kind: "accept" });
    if (voter) steps.push(...voteSteps(state.votes, voter));
  }
  if (voter) steps.push({ kind: "change" });
  return steps;
}

/** Why a wallet can't be voted for in this role, or null: the contracts refuse the same (SAME_WALLET). */
export function candidateError(view: RoleView, candidate: string): string | null {
  if (!candidate) return "Enter the wallet's address (tz…).";
  if (!isWalletAddress(candidate)) return "That isn't a wallet address (tz1, tz2, tz3 or tz4).";
  if (view.role === "payout") return candidate === view.holder ? "That wallet is already the payout wallet." : null;
  if (candidate === view.admin) return "That wallet is already the admin wallet.";
  if (candidate === view.guardian) return "That wallet is already the guardian.";
  return null;
}

export type MinterChange = { minter: string; votes: StandingVote[]; ready: Ready | null };

/** Minters voted on and not added yet, with the votes that still count. */
export function minterChanges(contracts: ContractsState, now: number): MinterChange[] {
  const { collection } = contracts;
  return collection.minterVotes.flatMap(({ minter, votes }) => {
    if (collection.minters.includes(minter)) return [];
    const state = changeState(votes, null, collection.epoch, now);
    return state.kind === "voting" ? [{ minter, votes: state.votes, ready: state.ready }] : [];
  });
}

export type MinterStep = VoteStep | { kind: "confirm" };

/** Either wallet adds a minter once one vote alone is ready; until then the other wallet can vote too or object. */
export function minterSteps(change: MinterChange, voter: Voter | null, now: number): MinterStep[] {
  if (!voter) return [];
  if (isReadyNow(change.ready, now)) {
    const mine = change.votes.find((vote) => vote.by === voter);
    return mine ? [{ kind: "confirm" }, { kind: "withdraw" }] : [{ kind: "confirm" }, { kind: "object" }];
  }
  return voteSteps(change.votes, voter);
}

export function minterError(contracts: ContractsState, minter: string): string | null {
  if (!minter) return "Enter the contract's address (KT1…).";
  if (!isContractAddress(minter)) return "A seller is a contract address (KT1…).";
  if (contracts.collection.minters.includes(minter)) return "That contract is already one of your sellers.";
  return null;
}
