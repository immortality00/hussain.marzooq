// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RoleRow } from "@/app/admin/(protected)/nft/components/RoleRow";
import type { ChainAction } from "@/app/admin/(protected)/nft/components/useChainAction";
import { roleViews } from "@/app/admin/(protected)/nft/lib/wallet-changes";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractsState, ControlState } from "@/lib/server/nft-contracts-state";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const GUARDIAN_AND_PAYOUT = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const NEW = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const none = { byAdmin: null, byGuardian: null };
const control = (address: string): ControlState => ({
  address,
  administrator: ADMIN,
  guardian: GUARDIAN_AND_PAYOUT,
  epoch: 0,
  adminVotes: none,
  adminApproved: null,
  guardianVotes: none,
  guardianApproved: null,
});
// Shadownet as it stands: the guardian is also the payout wallet.
const contracts: ContractsState = {
  collection: { ...control(TEZOS_CONTRACTS.collection), minters: [TEZOS_CONTRACTS.sale], minterVotes: [], nextTokenId: 3 },
  sale: { ...control(TEZOS_CONTRACTS.sale), paused: false },
  offers: { ...control(TEZOS_CONTRACTS.offers), paused: false },
  payout: { ...control(TEZOS_CONTRACTS.payout), wallet: GUARDIAN_AND_PAYOUT, payoutVotes: none, payoutApproved: null, wrappedMutez: 0 },
  readAt: new Date(NOW).toISOString(),
};
const guardian = roleViews(contracts, NOW).find((view) => view.role === "guardian")!;

function setup(me: string | null, balance?: number) {
  const run = vi.fn(async () => true);
  const action: ChainAction = { busy: false, run };
  render(createElement(RoleRow, { view: guardian, me, now: NOW, action, balance }));
  return run;
}

afterEach(cleanup);

describe("the guardian row", () => {
  test("shows who holds it; without a wallet, there is nothing to press", () => {
    setup(null);
    expect(screen.getByText("Guardian")).toBeTruthy();
    expect(screen.getByRole("link", { name: GUARDIAN_AND_PAYOUT })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("Gate 2's vote: the payout wallet as guardian is stopped in words, and nothing reaches the wallet", async () => {
    const run = setup(ADMIN);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.change(screen.getByLabelText("New guardian"), { target: { value: GUARDIAN_AND_PAYOUT } });
    fireEvent.click(screen.getByRole("button", { name: "Vote for this wallet" }));
    await screen.findByText("That wallet is already the guardian.");
    expect(screen.getByLabelText("New guardian").getAttribute("aria-invalid")).toBe("true");
    expect(run).not.toHaveBeenCalled();
  });

  test("an address with a typo is stopped before anything is asked or sent", async () => {
    const run = setup(ADMIN);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.change(screen.getByLabelText("New guardian"), { target: { value: "tz1cmeU9i9W5AmpAjX6ZfdvU1G1MSxxRgLWq" } });
    fireEvent.click(screen.getByRole("button", { name: "Vote for this wallet" }));
    await screen.findByText("That address isn't valid: check it for a typo.");
    expect(run).not.toHaveBeenCalled();
  });

  test("a new wallet asks first, naming it in full, then goes to the wallet", async () => {
    const run = setup(ADMIN);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.change(screen.getByLabelText("New guardian"), { target: { value: NEW } });
    fireEvent.click(screen.getByRole("button", { name: "Vote for this wallet" }));
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    const [{ question, calls, done }] = run.mock.calls[0] as unknown as [Parameters<ChainAction["run"]>[0]];
    expect(question).toMatchObject({ heading: "Vote for this wallet as the guardian?", detail: NEW });
    expect(done).toBe("Vote cast for tz1cmeU…RgLWq as the guardian.");
    expect((await calls()).map((call) => call.entrypoint)).toEqual(["propose_guardian", "propose_guardian", "propose_guardian", "propose_guardian"]);
  });
});

describe("what a wallet row shows", () => {
  const voted = (vote: { candidate: string | null }): ContractsState => ({
    ...contracts,
    payout: { ...contracts.payout, payoutVotes: { byAdmin: { ...vote, at: new Date(NOW - 3_600_000).toISOString(), epoch: 0 }, byGuardian: null } },
  });
  const payoutRow = (state: ContractsState) => {
    const view = roleViews(state, NOW).find((entry) => entry.role === "payout")!;
    render(createElement(RoleRow, { view, me: null, now: NOW, action: { busy: false, run: vi.fn(async () => true) } }));
  };

  test("its balance, marked under 1 tez; an alert's link finds the row by its role", () => {
    setup(null, 844_584_168);
    expect(screen.getByText("844.58 tez")).toBeTruthy();
    cleanup();
    setup(null, 420_000);
    expect(screen.getByText("0.42 tez — under 1 tez")).toBeTruthy();
    expect(document.querySelector('[data-focus-target="guardian"]')).not.toBeNull();
  });

  test("a vote for a wallet is red while it can pass; an objection alone is not", () => {
    payoutRow(voted({ candidate: NEW }));
    expect(screen.getByRole("list").className).toContain("destructive");
    cleanup();
    payoutRow(voted({ candidate: null }));
    expect(screen.getByRole("list").className).not.toContain("destructive");
  });
});
