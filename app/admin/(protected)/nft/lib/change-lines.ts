import type { ConfirmQuestion } from "@/components/admin/choice-dialog/ConfirmDialog";
import { startSentence } from "@/lib/nft/alert-words/context";
import { shortWallet, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import {
  VOTE_LIFE_MS,
  type ChangeState,
  type MinterChange,
  type MinterStep,
  type Ready,
  type RoleStep,
  type RoleView,
  type StandingVote,
  type Voter,
  type WalletRole,
} from "./wallet-changes";

// The changes under way, in sentences (who voted for what, when, and what can happen next), and the
// question asked before each step goes to the wallet, with the message once it is done.

export const ROLE_TITLE: Record<WalletRole, string> = { admin: "Admin wallet", guardian: "Guardian", payout: "Payout wallet" };
const ROLE_NAME: Record<WalletRole, string> = { admin: "the admin wallet", guardian: "the guardian", payout: "the payout wallet" };
const VOTER_NAME: Record<Voter, string> = { admin: "admin wallet", guardian: "guardian" };
const other = (voter: Voter): Voter => (voter === "admin" ? "guardian" : "admin");

export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const lapsesFrom = (now: number) => when(new Date(now + VOTE_LIFE_MS).toISOString());

function voteLine(vote: StandingVote, me: Voter | null) {
  const who = `The ${VOTER_NAME[vote.by]}${vote.by === me ? " (you)" : ""}`;
  return vote.candidate ? `${who} voted for ${shortWallet(vote.candidate)} on ${when(vote.at)}.` : `${who} objected on ${when(vote.at)}.`;
}

/** No vote passes alone: say what is missing. */
function blockedLine(votes: StandingVote[], alone: string) {
  const [first, second] = votes.filter((vote) => vote.candidate);
  if (second) return "Nothing changes until both wallets vote for the same address.";
  const objection = votes.find((vote) => !vote.candidate);
  if (first?.candidate && objection) return `Nothing changes unless the ${VOTER_NAME[objection.by]} votes for ${shortWallet(first.candidate)} too.`;
  const last = votes.map((vote) => vote.lapses).sort().at(-1) ?? "";
  return `Until ${when(last)}, ${alone} needs both wallets.`;
}

function readyLine(votes: StandingVote[], subject: string, outcome: string, ready: Ready, now: number) {
  const objector = VOTER_NAME[other(votes[0].by)];
  return Date.parse(ready.from) <= now
    ? `${subject} can ${outcome} now, until ${when(ready.until)}, unless the ${objector} objects first.`
    : `${subject} can ${outcome} from ${when(ready.from)} to ${when(ready.until)}, unless the ${objector} objects first.`;
}

export function roleLines(state: ChangeState, role: WalletRole, me: Voter | null, now: number): string[] {
  if (state.kind === "idle") return [];
  const outcome = `become ${ROLE_NAME[role]}`;
  if (state.kind === "approved") return [`Both wallets voted for ${shortWallet(state.candidate)}: it can ${outcome} until ${when(state.until)}.`];
  const lines = state.votes.map((vote) => voteLine(vote, me));
  const { ready } = state;
  lines.push(ready ? readyLine(state.votes, shortWallet(ready.candidate), outcome, ready, now) : blockedLine(state.votes, "a change"));
  return lines;
}

export function minterLines(change: MinterChange, me: Voter | null, now: number): string[] {
  const lines = change.votes.map((vote) => voteLine(vote, me));
  lines.push(change.ready ? readyLine(change.votes, "It", "be added", change.ready, now) : blockedLine(change.votes, "adding it"));
  return lines;
}

export const roleStepLabel = (step: RoleStep, role: WalletRole, idle: boolean): string =>
  step.kind === "agree"
    ? `Vote for ${shortWallet(step.candidate)} too`
    : step.kind === "object"
      ? "Object"
      : step.kind === "withdraw"
        ? "Cancel this change"
        : step.kind === "accept"
          ? `Become ${ROLE_NAME[role]}`
          : idle
            ? "Change"
            : "Vote for another wallet";

export const minterStepLabel = (step: MinterStep): string =>
  step.kind === "agree" ? "Vote for it too" : step.kind === "object" ? "Object" : step.kind === "withdraw" ? "Cancel this change" : "Add it now";

type Asked = { question: ConfirmQuestion; done: string };

const objectQuestion = (heading: string, alone: string, now: number): Asked => ({
  question: { heading, detail: `Until ${lapsesFrom(now)}, ${alone} needs both wallets.`, action: "Object" },
  done: "Objection cast.",
});

const withdrawQuestion = (alone: string, now: number): Asked => ({
  question: {
    heading: "Cancel this change?",
    detail: `Your vote becomes an objection: until ${lapsesFrom(now)}, ${alone} needs both wallets.`,
    action: "Cancel the change",
    cancelLabel: "Keep it",
  },
  done: "Change cancelled.",
});

/** `candidate` is the address voted for (a typed one for "change"); `me` the connected wallet. */
export function roleAsk(view: RoleView, step: RoleStep, candidate: string, me: string, now = Date.now()): Asked {
  const name = ROLE_NAME[view.role];
  if (step.kind === "object") return objectQuestion(`Object to any change of ${name}?`, "a change", now);
  if (step.kind === "withdraw") return withdrawQuestion("a change", now);
  if (step.kind === "accept") {
    const detail =
      view.role === "payout"
        ? `Every sale and royalty goes to ${shortWallet(me)} from then on.`
        : `${shortWallet(me)} takes over from ${shortWallet(view.holder)} on all four contracts. Every other open vote ends.`;
    return { question: { heading: `Make this wallet ${name}?`, detail, action: "Take over", variant: "solid" }, done: `${shortWallet(me)} is now ${name}.` };
  }
  return {
    question: { heading: `Vote for this wallet as ${name}?`, detail: candidate, action: "Vote", variant: "solid" },
    done: step.kind === "agree" ? `Both wallets voted for ${shortWallet(candidate)}: it can become ${name} now.` : `Vote cast for ${shortWallet(candidate)} as ${name}.`,
  };
}

/** The site's two selling contracts, in the words of their alerts, and what stops without each. */
const SITE_SELLERS: Record<string, { name: string; without: string }> = {
  [TEZOS_CONTRACTS.sale]: { name: "your sale contract", without: "Nobody can buy on your site until it is voted in again." },
  [TEZOS_CONTRACTS.offers]: {
    name: "your offers contract",
    without: "You can't accept offers for copies your collection holds until it is voted in again.",
  },
};

export function minterAsk(step: MinterStep | { kind: "change" } | { kind: "remove" }, minter: string, now = Date.now()): Asked {
  const site = SITE_SELLERS[minter];
  const name = site?.name ?? shortWallet(minter);
  const contract = site?.name ?? "this contract";
  const canSell = `${startSentence(name)} can sell your art.`;
  if (step.kind === "object") return objectQuestion(`Object to ${contract} selling your art?`, "adding it", now);
  if (step.kind === "withdraw") return withdrawQuestion("adding it", now);
  if (step.kind === "remove") {
    return {
      question: { heading: `Remove ${name}?`, detail: site?.without ?? "It can't sell your art any more.", action: "Remove", variant: "danger" },
      done: `${startSentence(name)} can't sell any more.`,
    };
  }
  if (step.kind === "confirm") {
    return {
      question: {
        heading: `Let ${name} sell your art?`,
        detail: "It can sell copies, within each artwork's edition and never below its floor.",
        action: "Add",
        variant: "solid",
      },
      done: canSell,
    };
  }
  return {
    question: { heading: `Vote to let ${contract} sell your art?`, detail: minter, action: "Vote", variant: "solid" },
    done: step.kind === "agree" ? canSell : `Vote cast for ${name}.`,
  };
}
