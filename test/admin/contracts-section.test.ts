// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ContractsSection } from "@/app/admin/(protected)/nft/components/ContractsSection";
import type { ChainAction } from "@/app/admin/(protected)/nft/components/useChainAction";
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
  payout: { ...control(TEZOS_CONTRACTS.payout), wallet: GUARDIAN, payoutVotes: none, payoutApproved: null },
  readAt: new Date(NOW).toISOString(),
};

function show(contracts: ContractsState) {
  const action: ChainAction = { busy: false, run: vi.fn(async () => true) };
  render(createElement(ContractsSection, { contracts, me: null, now: NOW, action, status: null }));
}

afterEach(cleanup);

test("each contract's address, the minters as their own row, and no line added under an address", () => {
  show(base);
  for (const title of ["Collection", "Minters", "Sale", "Payout"]) expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Sale contract$/ }).textContent).toBe(`${TEZOS_CONTRACTS.sale} · Sale contract`);
  expect(screen.getByText("7 registered")).toBeTruthy();
  for (const added of ["Holds the artworks", "Sells copies at the prices listed", "Passes every sale and royalty on to the payout wallet", "Minter"]) {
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
