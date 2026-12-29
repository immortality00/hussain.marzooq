// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ContractsSection } from "@/app/admin/(protected)/nft/components/ContractsSection";
import type { ChainAction, ChainRun } from "@/app/admin/(protected)/nft/components/useChainAction";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractsState, ControlState } from "@/lib/server/nft-contracts-state";

// The Contracts section as it was before the watch, rows and words — nothing added under an address; a change under
// way shows red. (What the menu's badge counts are the unread alerts, listed in their own card.)

const NOW = Date.parse("2026-12-04T12:00:00Z");
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const GUARDIAN = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const none = { byAdmin: null, byGuardian: null };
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

function show(contracts: ContractsState, me: string | null = null) {
  const run = vi.fn<(step: ChainRun) => Promise<boolean>>(async () => true);
  const action: ChainAction = { busy: false, run };
  render(createElement(ContractsSection, { contracts, me, now: NOW, action, status: null }));
  return run;
}

afterEach(cleanup);

test("each contract's address, the contracts that may sell in their own row, and no line added under an address", () => {
  show(base);
  for (const title of ["Collection", "Sellers", "Sale", "Payout"]) expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Sale contract$/ }).textContent).toBe(`${TEZOS_CONTRACTS.sale} · Sale contract`);
  expect(screen.getByText("7 minted")).toBeTruthy();
  for (const added of ["Holds the artworks", "Sells copies at the prices listed", "Passes every sale and royalty on to the payout wallet", "Minters"]) {
    expect(screen.queryByText(added)).toBeNull();
  }
});

test("a minter voted for and every sale paused show red, in their own rows", () => {
  const vote = { byAdmin: { candidate: "KT1Minter", at: new Date(NOW - 3_600_000).toISOString(), epoch: 0 }, byGuardian: null };
  show({
    ...base,
    collection: { ...base.collection, minterVotes: [{ minter: "KT1Minter", votes: vote }] },
    sale: { ...base.sale, paused: true },
  });
  expect(screen.getByText("All sales paused").className).toContain("text-destructive");
  expect(screen.getByRole("link", { name: "KT1Minter" }).nextElementSibling?.className).toContain("destructive");
});

test("the sale contract removed: nobody can buy, whatever its own pause says", () => {
  const removed = { ...base, collection: { ...base.collection, minters: [TEZOS_CONTRACTS.offers] } };
  show(removed);
  expect(screen.getByText("Nobody can buy").className).toContain("text-destructive");
  cleanup();

  const run = show({ ...removed, sale: { ...base.sale, paused: true } }, ADMIN);
  expect(screen.getByText("All sales paused")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Resume all sales" }));
  expect(run.mock.calls[0]![0].done).toBe("All sales resumed. Nobody can buy until your sale contract is voted in again.");
  cleanup();

  show(base);
  expect(screen.getByText("All sales open").className).not.toContain("text-destructive");
});

test("royalties paid in objkt's wrapped tez: seen by everyone, sent on by the admin wallet or the guardian, only to the payout wallet", async () => {
  const holding = { ...base, payout: { ...base.payout, wrappedMutez: 1_250_000 } };
  show(holding);
  expect(screen.getByText("1.25 oXTZ waiting").className).toContain("amber");
  expect(screen.queryByRole("button", { name: /payout wallet/ })).toBeNull();
  cleanup();

  for (const me of [ADMIN, GUARDIAN]) {
    const run = show(holding, me);
    fireEvent.click(screen.getByRole("button", { name: "Send 1.25 oXTZ to the payout wallet" }));
    expect(await run.mock.calls[0]![0].calls()).toEqual([
      { contract: TEZOS_CONTRACTS.payout, entrypoint: "forward_fa12", args: { token: TEZOS_CONTRACTS.wrappedTez, amount: "1250000" } },
    ]);
    cleanup();
  }

  show(base, ADMIN);
  expect(screen.queryByText(/oXTZ/)).toBeNull();
});
