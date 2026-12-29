import { describe, expect, test } from "vitest";
import { minterAsk, minterLines, roleAsk, roleLines, roleStepLabel } from "@/app/admin/(protected)/nft/lib/change-lines";
import { minterCalls, roleCalls } from "@/app/admin/(protected)/nft/lib/step-calls";
import {
  candidateError,
  changeState,
  minterChanges,
  minterError,
  minterSteps,
  roleSteps,
  roleViews,
  type RoleView,
} from "@/app/admin/(protected)/nft/lib/wallet-changes";
import { shortWallet, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractsState, ControlState, Votes } from "@/lib/server/nft-contracts-state";

// The vote rules of hussain-nft-contracts (tezos/contracts/control.py, minters.py, payout.py), read back.
const NOW = Date.parse("2026-11-29T12:00:00Z");
const HOUR = 3_600_000;
const at = (hoursAgo: number) => new Date(NOW - hoursAgo * HOUR).toISOString();
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const GUARDIAN = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const NEW = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const OTHER = "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb";
const MINTER = "KT1MMHoyb2hmQet7FcSJ9UvMqDtXf8PEuyPT";
const none: Votes = { byAdmin: null, byGuardian: null };

const control = (address: string, over: Partial<ControlState> = {}): ControlState => ({
  address,
  administrator: ADMIN,
  guardian: GUARDIAN,
  epoch: 3,
  adminVotes: none,
  adminApproved: null,
  guardianVotes: none,
  guardianApproved: null,
  ...over,
});

/** On Shadownet the guardian is also the payout wallet. */
function contracts(over: Partial<ControlState> = {}, extra: Partial<ContractsState["collection"]> = {}, payout: Partial<ContractsState["payout"]> = {}): ContractsState {
  return {
    collection: { ...control(TEZOS_CONTRACTS.collection, over), minters: [TEZOS_CONTRACTS.sale], minterVotes: [], nextTokenId: 3, ...extra },
    sale: { ...control(TEZOS_CONTRACTS.sale, over), paused: false },
    offers: { ...control(TEZOS_CONTRACTS.offers, over), paused: false },
    payout: { ...control(TEZOS_CONTRACTS.payout, over), wallet: GUARDIAN, payoutVotes: none, payoutApproved: null, wrappedMutez: 0, ...payout },
    readAt: new Date(NOW).toISOString(),
  };
}

const view = (state: ContractsState, role: RoleView["role"]) => roleViews(state, NOW).find((entry) => entry.role === role)!;
const kinds = (steps: { kind: string }[]) => steps.map((step) => step.kind);

describe("what a change looks like now", () => {
  test("nothing under way", () => {
    expect(changeState(none, null, 3, NOW)).toEqual({ kind: "idle" });
  });

  test("a vote counts for 9 days in its own epoch; one alone is ready 48 hours after it was cast", () => {
    const vote = { candidate: NEW, at: at(24), epoch: 3 };
    const state = changeState({ byAdmin: vote, byGuardian: null }, null, 3, NOW);
    expect(state).toMatchObject({ kind: "voting", ready: { candidate: NEW, from: at(-24), until: at(24 - 216) } });
    expect(changeState({ byAdmin: { ...vote, epoch: 2 }, byGuardian: null }, null, 3, NOW)).toEqual({ kind: "idle" });
    expect(changeState({ byAdmin: { ...vote, at: at(216) }, byGuardian: null }, null, 3, NOW)).toEqual({ kind: "idle" });
  });

  test("an objection that counts stops a vote passing alone", () => {
    const state = changeState(
      { byAdmin: { candidate: NEW, at: at(72), epoch: 3 }, byGuardian: { candidate: null, at: at(1), epoch: 3 } },
      null,
      3,
      NOW
    );
    expect(state).toMatchObject({ kind: "voting", ready: null });
  });

  test("an approval is open in its epoch until it lapses", () => {
    const approved = { candidate: NEW, until: at(-48), epoch: 3 };
    expect(changeState(none, approved, 3, NOW)).toEqual({ kind: "approved", candidate: NEW, until: approved.until });
    expect(changeState(none, { ...approved, until: at(1) }, 3, NOW)).toEqual({ kind: "idle" });
    expect(changeState(none, approved, 4, NOW)).toEqual({ kind: "idle" });
  });

  test("the four contracts are read as one role, and flagged when they disagree", () => {
    const admin = view(contracts(), "admin");
    expect(admin).toMatchObject({ holder: ADMIN, admin: ADMIN, guardian: GUARDIAN, split: null });
    const apart = contracts();
    apart.sale = { ...apart.sale, adminVotes: { byAdmin: { candidate: NEW, at: at(1), epoch: 3 }, byGuardian: null } };
    expect(view(apart, "admin").split?.map((entry) => [entry.name, entry.state.kind])).toEqual([
      ["Collection", "idle"],
      ["Sale", "voting"],
      ["Payout", "idle"],
      ["Offers", "idle"],
    ]);
    expect(view(contracts(), "payout")).toMatchObject({ holder: GUARDIAN, split: null });
  });
});

describe("the steps each wallet can take", () => {
  test("without a wallet, or with a wallet that isn't one of the two, nothing", () => {
    expect(roleSteps(view(contracts(), "admin"), null, NOW)).toEqual([]);
    expect(roleSteps(view(contracts(), "admin"), NEW, NOW)).toEqual([]);
  });

  test("with nothing under way, either wallet can start a change", () => {
    expect(kinds(roleSteps(view(contracts(), "guardian"), ADMIN, NOW))).toEqual(["change"]);
    expect(kinds(roleSteps(view(contracts(), "guardian"), GUARDIAN, NOW))).toEqual(["change"]);
  });

  test("after one wallet voted: it can take its vote back; the other can vote for it too or object; the new wallet waits 48 hours", () => {
    const state = contracts({ adminVotes: { byAdmin: { candidate: NEW, at: at(24), epoch: 3 }, byGuardian: null } });
    expect(kinds(roleSteps(view(state, "admin"), ADMIN, NOW))).toEqual(["withdraw", "change"]);
    expect(roleSteps(view(state, "admin"), GUARDIAN, NOW)).toEqual([{ kind: "agree", candidate: NEW }, { kind: "object" }, { kind: "change" }]);
    expect(roleSteps(view(state, "admin"), NEW, NOW)).toEqual([]);
    const later = contracts({ adminVotes: { byAdmin: { candidate: NEW, at: at(49), epoch: 3 }, byGuardian: null } });
    expect(roleSteps(view(later, "admin"), NEW, NOW)).toEqual([{ kind: "accept" }]);
  });

  test("after an objection, the objector can still vote for it; nobody objects twice", () => {
    const state = contracts({
      guardianVotes: { byAdmin: { candidate: NEW, at: at(60), epoch: 3 }, byGuardian: { candidate: null, at: at(2), epoch: 3 } },
    });
    expect(roleSteps(view(state, "guardian"), GUARDIAN, NOW)).toEqual([{ kind: "agree", candidate: NEW }, { kind: "change" }]);
    expect(kinds(roleSteps(view(state, "guardian"), ADMIN, NOW))).toEqual(["withdraw", "change"]);
    expect(roleSteps(view(state, "guardian"), NEW, NOW)).toEqual([]);
  });

  test("once both wallets voted, only the new wallet can act: it takes over", () => {
    const state = contracts({ adminApproved: { candidate: NEW, until: at(-100), epoch: 3 } });
    expect(roleSteps(view(state, "admin"), NEW, NOW)).toEqual([{ kind: "accept" }]);
    expect(roleSteps(view(state, "admin"), ADMIN, NOW)).toEqual([]);
    expect(roleSteps(view(state, "admin"), GUARDIAN, NOW)).toEqual([]);
  });

  test("the payout wallet can be one of the two voting wallets, and can then accept as itself", () => {
    const state = contracts({}, {}, { wallet: OTHER, payoutVotes: { byAdmin: { candidate: ADMIN, at: at(50), epoch: 3 }, byGuardian: null } });
    expect(kinds(roleSteps(view(state, "payout"), ADMIN, NOW))).toEqual(["accept", "withdraw", "change"]);
  });
});

describe("addresses are checked the way the contracts check them", () => {
  test("the vote that failed in Gate 2: the payout wallet voted in as guardian, which it already is", () => {
    expect(candidateError(view(contracts(), "guardian"), GUARDIAN)).toBe("That wallet is already the guardian.");
    expect(candidateError(view(contracts(), "admin"), GUARDIAN)).toBe("That wallet is already the guardian.");
    expect(candidateError(view(contracts(), "guardian"), ADMIN)).toBe("That wallet is already the admin wallet.");
    expect(candidateError(view(contracts(), "payout"), GUARDIAN)).toBe("That wallet is already the payout wallet.");
  });

  test("a new wallet passes; anything that isn't a wallet doesn't", () => {
    expect(candidateError(view(contracts(), "guardian"), NEW)).toBeNull();
    expect(candidateError(view(contracts(), "payout"), ADMIN)).toBeNull();
    expect(candidateError(view(contracts(), "admin"), "")).toBe("Enter the wallet's address (tz…).");
    expect(candidateError(view(contracts(), "admin"), MINTER)).toBe("That isn't a wallet address (tz1, tz2, tz3 or tz4).");
  });

  test("a minter is a contract that isn't a minter yet", () => {
    expect(minterError(contracts(), MINTER)).toBeNull();
    expect(minterError(contracts(), TEZOS_CONTRACTS.sale)).toBe("That contract is already one of your sellers.");
    expect(minterError(contracts(), NEW)).toBe("A seller is a contract address (KT1…).");
  });
});

describe("minters", () => {
  const voted = (hoursAgo: number) =>
    contracts({}, { minterVotes: [{ minter: MINTER, votes: { byAdmin: { candidate: MINTER, at: at(hoursAgo), epoch: 3 }, byGuardian: null } }] });

  test("votes on a contract that is a minter already, or that lapsed, are left out", () => {
    expect(minterChanges(voted(1), NOW).map((change) => change.minter)).toEqual([MINTER]);
    expect(minterChanges(voted(300), NOW)).toEqual([]);
    const added = voted(1);
    added.collection.minters.push(MINTER);
    expect(minterChanges(added, NOW)).toEqual([]);
  });

  test("before 48 hours the other wallet votes too or objects; after, either wallet adds it", () => {
    const [early] = minterChanges(voted(1), NOW);
    expect(kinds(minterSteps(early, "guardian", NOW))).toEqual(["agree", "object"]);
    expect(kinds(minterSteps(early, "admin", NOW))).toEqual(["withdraw"]);
    const [ready] = minterChanges(voted(50), NOW);
    expect(kinds(minterSteps(ready, "guardian", NOW))).toEqual(["confirm", "object"]);
    expect(kinds(minterSteps(ready, "admin", NOW))).toEqual(["confirm", "withdraw"]);
    expect(minterSteps(ready, null, NOW)).toEqual([]);
  });

  test("in words", () => {
    const [ready] = minterChanges(voted(50), NOW);
    const lines = minterLines(ready, "admin", NOW);
    expect(lines[0]).toMatch(/^The admin wallet \(you\) voted for KT1MMHo…EuyPT on /);
    expect(lines[1]).toMatch(/^It can be added now, until .+, unless the guardian objects first\.$/);
  });
});

describe("in words", () => {
  test("a lone vote names who voted, for whom, and from when the new wallet can take over", () => {
    const state = view(contracts({ adminVotes: { byAdmin: { candidate: NEW, at: at(24), epoch: 3 }, byGuardian: null } }), "admin");
    const lines = roleLines(state.state, "admin", "guardian", NOW);
    expect(lines[0]).toMatch(/^The admin wallet voted for tz1cmeU…RgLWq on /);
    expect(lines[1]).toMatch(/^tz1cmeU…RgLWq can become the admin wallet from .+ to .+, unless the guardian objects first\.$/);
  });

  test("what blocks a change", () => {
    const objected = changeState(
      { byAdmin: { candidate: NEW, at: at(10), epoch: 3 }, byGuardian: { candidate: null, at: at(1), epoch: 3 } },
      null,
      3,
      NOW
    );
    expect(roleLines(objected, "guardian", "guardian", NOW)).toEqual([
      expect.stringMatching(/^The admin wallet voted for tz1cmeU…RgLWq on /),
      expect.stringMatching(/^The guardian \(you\) objected on /),
      "Nothing changes unless the guardian votes for tz1cmeU…RgLWq too.",
    ]);
    const apart = changeState(
      { byAdmin: { candidate: NEW, at: at(10), epoch: 3 }, byGuardian: { candidate: OTHER, at: at(1), epoch: 3 } },
      null,
      3,
      NOW
    );
    expect(roleLines(apart, "admin", null, NOW).at(-1)).toBe("Nothing changes until both wallets vote for the same address.");
    const alone = changeState({ byAdmin: null, byGuardian: { candidate: null, at: at(1), epoch: 3 } }, null, 3, NOW);
    expect(roleLines(alone, "payout", null, NOW).at(-1)).toMatch(/^Until .+, a change needs both wallets\.$/);
  });

  test("an approval, and the buttons' words", () => {
    expect(roleLines({ kind: "approved", candidate: NEW, until: at(-24) }, "payout", null, NOW)[0]).toMatch(
      /^Both wallets voted for tz1cmeU…RgLWq: it can become the payout wallet until /
    );
    expect(roleStepLabel({ kind: "agree", candidate: NEW }, "admin", false)).toBe("Vote for tz1cmeU…RgLWq too");
    expect(roleStepLabel({ kind: "accept" }, "guardian", false)).toBe("Become the guardian");
    expect(roleStepLabel({ kind: "change" }, "admin", true)).toBe("Change");
    expect(roleStepLabel({ kind: "change" }, "admin", false)).toBe("Vote for another wallet");
  });

  test("each step asks first, naming the address in full", () => {
    const admin = view(contracts(), "admin");
    expect(roleAsk(admin, { kind: "change" }, NEW, ADMIN, NOW)).toEqual({
      question: { heading: "Vote for this wallet as the admin wallet?", detail: NEW, action: "Vote", variant: "solid" },
      done: "Vote cast for tz1cmeU…RgLWq as the admin wallet.",
    });
    expect(roleAsk(admin, { kind: "accept" }, "", NEW, NOW).question.detail).toBe(
      "tz1cmeU…RgLWq takes over from tz1YQYn…dEsAP on all four contracts. Every other open vote ends."
    );
    expect(roleAsk(view(contracts(), "payout"), { kind: "accept" }, "", NEW, NOW).question.detail).toBe(
      "Every sale and royalty goes to tz1cmeU…RgLWq from then on."
    );
    expect(roleAsk(admin, { kind: "withdraw" }, "", ADMIN, NOW).question).toMatchObject({ action: "Cancel the change", cancelLabel: "Keep it" });
  });

  test("the contracts allowed to sell: his own by name, in the words of their alerts, any other by its address", () => {
    const { sale, offers } = TEZOS_CONTRACTS;
    expect(minterAsk({ kind: "remove" }, sale, NOW)).toEqual({
      question: { heading: "Remove your sale contract?", detail: "Nobody can buy on your site until it is voted in again.", action: "Remove", variant: "danger" },
      done: "Your sale contract can't sell any more.",
    });
    expect(minterAsk({ kind: "remove" }, offers, NOW).question).toMatchObject({
      heading: "Remove your offers contract?",
      detail: "You can't accept offers for copies your collection holds until it is voted in again.",
    });
    expect(minterAsk({ kind: "remove" }, MINTER, NOW)).toMatchObject({
      question: { heading: `Remove ${shortWallet(MINTER)}?`, detail: "It can't sell your art any more." },
      done: `${shortWallet(MINTER)} can't sell any more.`,
    });
    expect(minterAsk({ kind: "change" }, sale, NOW)).toMatchObject({
      question: { heading: "Vote to let your sale contract sell your art?", detail: sale },
      done: "Vote cast for your sale contract.",
    });
    expect(minterAsk({ kind: "agree", candidate: sale }, sale, NOW).done).toBe("Your sale contract can sell your art.");
    expect(minterAsk({ kind: "change" }, MINTER, NOW)).toMatchObject({
      question: { heading: "Vote to let this contract sell your art?", detail: MINTER },
      done: `Vote cast for ${shortWallet(MINTER)}.`,
    });
    expect(minterAsk({ kind: "confirm" }, offers, NOW).question.heading).toBe("Let your offers contract sell your art?");
    expect(minterAsk({ kind: "object" }, MINTER, NOW).question.heading).toBe("Object to this contract selling your art?");
  });
});

describe("the calls behind each step", () => {
  const shape = (calls: { contract: string; entrypoint: string; args: unknown }[]) => calls.map((call) => [call.contract, call.entrypoint, call.args]);

  test("admin and guardian changes go to all four contracts; an objection and a taken-back vote are the same call", () => {
    expect(shape(roleCalls("guardian", { kind: "change" }, NEW, null))).toEqual([
      [TEZOS_CONTRACTS.collection, "propose_guardian", NEW],
      [TEZOS_CONTRACTS.sale, "propose_guardian", NEW],
      [TEZOS_CONTRACTS.payout, "propose_guardian", NEW],
      [TEZOS_CONTRACTS.offers, "propose_guardian", NEW],
    ]);
    expect(shape(roleCalls("admin", { kind: "withdraw" }, "", null))).toEqual(shape(roleCalls("admin", { kind: "object" }, "", null)));
    expect(roleCalls("admin", { kind: "accept" }, "", null).map((call) => call.entrypoint)).toEqual(["accept_admin", "accept_admin", "accept_admin", "accept_admin"]);
  });

  test("the payout wallet lives on the payout contract; its new wallet accepts with its public key", () => {
    expect(shape(roleCalls("payout", { kind: "agree", candidate: NEW }, NEW, null))).toEqual([[TEZOS_CONTRACTS.payout, "propose_payout", NEW]]);
    expect(shape(roleCalls("payout", { kind: "accept" }, "", "edpkKEY"))).toEqual([[TEZOS_CONTRACTS.payout, "accept_payout", "edpkKEY"]]);
    expect(shape(roleCalls("payout", { kind: "object" }, "", null))).toEqual([[TEZOS_CONTRACTS.payout, "cancel_payout", null]]);
  });

  test("minters", () => {
    expect(shape(minterCalls({ kind: "change" }, MINTER))).toEqual([[TEZOS_CONTRACTS.collection, "propose_minter", MINTER]]);
    expect(shape(minterCalls({ kind: "confirm" }, MINTER))).toEqual([[TEZOS_CONTRACTS.collection, "confirm_minter", MINTER]]);
    expect(shape(minterCalls({ kind: "remove" }, MINTER))).toEqual([[TEZOS_CONTRACTS.collection, "remove_minter", MINTER]]);
    expect(shape(minterCalls({ kind: "withdraw" }, MINTER))).toEqual([[TEZOS_CONTRACTS.collection, "cancel_minter", MINTER]]);
  });
});
