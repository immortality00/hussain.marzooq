import { describe, expect, test } from "vitest";
import { changePending, sectionOf } from "@/app/admin/(protected)/nft/lib/open-changes";
import { roleViews } from "@/app/admin/(protected)/nft/lib/wallet-changes";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { balanceText, isLowBalance } from "@/lib/nft/wallet-balance";
import type { ContractsState, ControlState, Votes } from "@/lib/server/nft-contracts-state";

// What is under way on the contracts (red on the Collections page), where an alert's link to a row lands, and the
// wallets' balances.

const NOW = Date.parse("2026-12-02T12:00:00Z");
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const GUARDIAN = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const NEW = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const none: Votes = { byAdmin: null, byGuardian: null };
const hourAgo = new Date(NOW - 3_600_000).toISOString();
const control = (address: string): ControlState => ({
  address,
  administrator: ADMIN,
  guardian: GUARDIAN,
  epoch: 0,
  adminVotes: none,
  adminApproved: null,
  guardianVotes: none,
  guardianApproved: null,
});
const base: ContractsState = {
  collection: { ...control(TEZOS_CONTRACTS.collection), minters: [TEZOS_CONTRACTS.sale], minterVotes: [], nextTokenId: 7 },
  sale: { ...control(TEZOS_CONTRACTS.sale), paused: false },
  offers: { ...control(TEZOS_CONTRACTS.offers), paused: false },
  payout: { ...control(TEZOS_CONTRACTS.payout), wallet: GUARDIAN, payoutVotes: none, payoutApproved: null, wrappedMutez: 0 },
  readAt: new Date(NOW).toISOString(),
};
const adminVote = (candidate: string | null): Votes => ({ byAdmin: { candidate, at: hourAgo, epoch: 0 }, byGuardian: null });

const payoutState = (contracts: ContractsState) => roleViews(contracts, NOW).find((view) => view.role === "payout")!.state;

describe("changes under way (red on the Collections page)", () => {
  test("nothing voted: nothing under way", () => {
    expect(changePending(payoutState(base))).toBe(false);
  });

  test("a vote for a new payout wallet is under way; the objection it becomes when cancelled is not", () => {
    expect(changePending(payoutState({ ...base, payout: { ...base.payout, payoutVotes: adminVote(NEW) } }))).toBe(true);
    expect(changePending(payoutState({ ...base, payout: { ...base.payout, payoutVotes: adminVote(null) } }))).toBe(false);
  });

  test("a vote past its 9 days no longer counts", () => {
    const old = { byAdmin: { candidate: NEW, at: new Date(NOW - 10 * 86_400_000).toISOString(), epoch: 0 }, byGuardian: null };
    expect(changePending(payoutState({ ...base, payout: { ...base.payout, payoutVotes: old } }))).toBe(false);
  });

  test("a vote for an address or an approval, never an objection alone", () => {
    expect(changePending({ kind: "idle" })).toBe(false);
    expect(changePending({ kind: "approved", candidate: NEW, until: "" })).toBe(true);
    expect(changePending({ kind: "voting", votes: [{ by: "admin", candidate: null, at: hourAgo, lapses: "" }], ready: null })).toBe(false);
  });
});

describe("an alert's link to a row", () => {
  test("a row's section, for a row the page doesn't show", () => {
    expect(sectionOf("guardian")).toBe("wallets");
    expect(sectionOf("payout-contract")).toBe("contracts");
    expect(sectionOf("minters")).toBe("contracts");
    expect(sectionOf("unfinished")).toBeNull();
  });
});

describe("wallet balances", () => {
  test("two decimals at most, rounded down; under 1 tez is low", () => {
    expect(balanceText(844_584_168)).toBe("844.58 tez");
    expect(balanceText(420_000)).toBe("0.42 tez");
    expect(balanceText(1_000_000)).toBe("1 tez");
    expect(isLowBalance(999_999)).toBe(true);
    expect(isLowBalance(1_000_000)).toBe(false);
  });
});
