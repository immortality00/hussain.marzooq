// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, Fragment } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import type { OfferedArtwork } from "@/lib/server/nft-offers";

// Collections → Offers: every offer in one place, with its artwork's picture; a press opens the offer's pop-up, and one
// or several are answered in one approval (Hussain, NFT3i Gate 2).

const api = vi.hoisted(() => ({
  artworks: [] as unknown[],
  kept: [] as unknown[],
  wallets: [] as (string | null)[],
  refreshed: [] as unknown[][],
  fails: 0,
  hold: false,
  history: [] as unknown[],
}));
vi.mock("@/lib/client/nft-admin-api", () => ({
  readAllOffers: async (wallet: string | null) => {
    api.wallets.push(wallet);
    if (api.hold) return new Promise(() => undefined);
    if (api.fails > 0) {
      api.fails -= 1;
      throw new Error("The offers could not be read (400).");
    }
    return api.artworks;
  },
  readTokenHistory: async () => api.history,
  refreshMintedToken: async (...input: unknown[]) => void api.refreshed.push(input),
  readContracts: async () => null,
}));
vi.mock("@/hooks/useAdminData", () => ({
  useAdminSlice: () => [{ settings: { minimumPriceMutez: 2_000_000 }, offered: api.kept }, () => undefined],
  useAdminData: () => null,
}));
vi.mock("@/components/admin/security/useConfirmIdentity", () => ({ useConfirmIdentity: () => ({ check: async () => true, dialog: null }) }));

import { OffersSection } from "@/app/admin/(protected)/nft/components/offers/OffersSection";
import { AdminStickyRegion } from "@/components/admin/AdminStickyStack";
import type { ChainRun } from "@/app/admin/(protected)/nft/components/useChainAction";

// jsdom has none; the bar measures its height with it.
vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });

const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const contracts = (paused = false) => ({ offers: { address: TEZOS_CONTRACTS.offers, administrator: ADMIN, paused } }) as unknown as ContractsState;
const offer = (id: number, tez: number, expiry = "2099-01-01T00:00:00Z") => ({ id, maker: MAKER, amountMutez: tez * 1_000_000, expiry });
const artwork = (over: Partial<OfferedArtwork> = {}): OfferedArtwork => ({
  tokenId: 4,
  mediaId: "66f1c0ffee0000000000aa01",
  title: "Muse",
  image: null,
  priceMutez: null,
  status: "not-listed",
  cap: 5,
  sold: 3,
  held: 2,
  owned: 0,
  royalty: 1000,
  commercial: false,
  offers: [offer(7, 5)],
  marketOffers: [],
  history: [],
  ...over,
});

function setup({ me = ADMIN as string | null, paused = false } = {}) {
  const runs: ChainRun[] = [];
  const run = vi.fn(async (step: ChainRun) => {
    runs.push(step);
    step.onStart?.();
    await step.afterConfirmed?.("ooHash");
    return true;
  });
  const ask = vi.fn(async () => true);
  const onAnswered = vi.fn();
  const setFeedback = vi.fn();
  const section = createElement(OffersSection, { contracts: contracts(paused), me, action: { busy: false, run }, ask, setFeedback, onAnswered });
  // Accept and Decline for several sit in the admin's bar at the top of the screen.
  render(createElement(Fragment, null, createElement(AdminStickyRegion), section));
  return { runs, ask, onAnswered, setFeedback };
}
const entrypoints = async (run: ChainRun) => (await run.calls()).map((entry) => entry.entrypoint);
const row = (title: string) => screen.findByRole("button", { name: new RegExp(`^Open the .* offer on ${title}$`) }).then((button) => button.closest("li")!);

beforeEach(() => Object.assign(api, { artworks: [], kept: [], wallets: [], refreshed: [], fails: 0, hold: false, history: [] }));
afterEach(cleanup);

describe("Collections → Offers", () => {
  test("what the site keeps shows before the chain answers", () => {
    Object.assign(api, { hold: true, kept: [artwork()] });
    setup();
    expect(screen.getByRole("button", { name: "Open the 5 tez offer on Muse" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Updating…" })).toBeTruthy();
  });

  test("no offers says so; a failed read says why, with Try again", async () => {
    api.fails = 1;
    setup();
    await screen.findByText("The offers could not be read (400).");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("No offers.");
  });

  test("an offer for a copy the collection holds: Accept in one call, signed by the admin wallet, then the artwork and its alert follow", async () => {
    api.artworks = [artwork()];
    const { runs, onAnswered } = setup({ me: null });
    fireEvent.click(within(await row("Muse")).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalled());
    expect(runs[0]!.signer).toBe(ADMIN);
    expect(runs[0]!.question!.heading).toBe("Accept 5 tez for “Muse”?");
    expect(await entrypoints(runs[0]!)).toEqual(["accept_held"]);
    expect(api.refreshed).toEqual([["66f1c0ffee0000000000aa01", "ooHash", [7]]]);
    expect(api.wallets.length).toBeGreaterThan(1);
  });

  test("the copy is the connected wallet's own: what it receives after the royalty, and the wallet that must sign", async () => {
    api.artworks = [artwork({ held: 0, owned: 1 })];
    const { runs } = setup();
    fireEvent.click(within(await row("Muse")).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(runs).toHaveLength(1));
    expect(runs[0]!.question!.detail).toContain("You receive 4.5 tez; the royalty, 0.5 tez, goes to the payout wallet.");
    expect(runs[0]!.signer).toBe(ADMIN);
    expect(await entrypoints(runs[0]!)).toEqual(["update_operators", "accept", "update_operators"]);
  });

  test("below the Minimum price it asks twice before the wallet; an offer nobody here can accept only takes Decline", async () => {
    api.artworks = [artwork({ offers: [offer(8, 1)] })];
    const { runs, ask } = setup();
    fireEvent.click(within(await row("Muse")).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(runs).toHaveLength(1));
    expect(ask).toHaveBeenCalledTimes(2);
    expect(runs[0]!.question).toBeNull();
    cleanup();

    api.artworks = [artwork({ held: 0 })];
    setup();
    const only = within(await row("Muse"));
    expect(only.getByText(/only a holder can accept/)).toBeTruthy();
    expect(only.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(only.getByRole("button", { name: "Decline" })).toBeTruthy();
  });

  test("an expired offer takes Return, never Accept; paused, Accept waits and Decline doesn't", async () => {
    api.artworks = [artwork({ offers: [offer(9, 3, "2020-01-01T00:00:00Z")] })];
    const { runs } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Return" }));
    await waitFor(() => expect(runs).toHaveLength(1));
    expect(await entrypoints(runs[0]!)).toEqual(["decline"]);
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    cleanup();

    api.artworks = [artwork()];
    setup({ paused: true });
    expect(((await screen.findByRole("button", { name: "Accept" })) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Decline" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(/all sales are paused/)).toBeTruthy();
  });
});

describe("offers made on objkt (NFT3k)", () => {
  const onObjkt = { id: 7, maker: MAKER, amountMutez: 5_000_000, currency: "oXTZ" as const, expiry: null, royalty: 1000, fee: 500 };

  test("beside his own contract's, even with the same number: marked, no end, and never a Decline", async () => {
    api.artworks = [artwork({ marketOffers: [onObjkt] })];
    setup();
    await screen.findByRole("button", { name: "Open the 5 oXTZ offer on Muse" });
    expect(screen.getByRole("button", { name: "Open the 5 tez offer on Muse" })).toBeTruthy();
    expect(screen.getByText("on objkt")).toBeTruthy();
    expect(screen.getByText(/no end/)).toBeTruthy();
    // The wallet holds no copy: only his own contract's can be answered.
    expect(screen.getAllByRole("button", { name: "Accept" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Decline" })).toHaveLength(1);
  });

  test("the connected wallet's own copy: through objkt, saying what it receives, the royalty and objkt's fee; paused or not", async () => {
    api.artworks = [artwork({ held: 0, owned: 1, offers: [], marketOffers: [onObjkt] })];
    const { runs, onAnswered } = setup({ paused: true });
    fireEvent.click(within(await row("Muse")).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalled());
    expect(runs[0]!.question!.heading).toBe("Accept 5 oXTZ for your copy of “Muse”?");
    expect(runs[0]!.question!.detail).toContain("You receive 4.25 oXTZ; the royalty, 0.5 oXTZ, goes to the payout contract, and objkt keeps 0.25 oXTZ.");
    expect(await entrypoints(runs[0]!)).toEqual(["update_operators", "fulfill_offer", "update_operators"]);
    // His own contract's alert with the same number isn't read by it.
    expect(api.refreshed).toEqual([["66f1c0ffee0000000000aa01", "ooHash", []]]);
  });

  test("ticked together, Decline counts only his own contract's", async () => {
    api.artworks = [artwork({ marketOffers: [onObjkt] })];
    const { runs } = setup();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select all offers" }));
    fireEvent.click(await screen.findByRole("button", { name: "Decline 1" }));
    await waitFor(() => expect(runs).toHaveLength(1));
    expect(await entrypoints(runs[0]!)).toEqual(["decline"]);
  });
});

describe("the offer's pop-up", () => {
  test("a row opens it: the artwork, that it isn't listed, its edition, the offer, the others on it and its history", async () => {
    api.artworks = [artwork({ offers: [offer(7, 5), offer(5, 3)] })];
    api.history = [{ event: "registered", hash: "ooMint", at: "2026-12-20T10:00:00Z", who: ADMIN, other: null, priceMutez: null, quantity: null, commercial: false, marketplace: null }];
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Open the 5 tez offer on Muse" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Offer on Muse" }));
    for (const text of ["Muse", "Not listed", "Limited edition · 3 of 5 collected", "5 tez", "Other offers on it", "3 tez"]) {
      expect(dialog.getAllByText(text).length).toBeGreaterThan(0);
    }
    expect(dialog.getByRole("link", { name: "Open the artwork" }).getAttribute("href")).toBe("/admin/media?edit=66f1c0ffee0000000000aa01&step=media");
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("a listed artwork shows its price; answered from the pop-up, it closes and the steps show on the page", async () => {
    api.artworks = [artwork({ priceMutez: 10_000_000, status: "available" })];
    const { runs } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Open the 5 tez offer on Muse" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("10 tez")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(runs).toHaveLength(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("several at once", () => {
  const two = () => [artwork({ offers: [offer(7, 5), offer(5, 3)] }), artwork({ tokenId: 6, mediaId: "66f1c0ffee0000000000aa02", title: "Dune", cap: 1, held: 1, offers: [offer(6, 9)] })];

  test("ticked offers are accepted in one approval, each from its own copy, and every artwork follows", async () => {
    api.artworks = two();
    const { runs } = setup();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select all offers" }));
    fireEvent.click(screen.getByRole("button", { name: "Accept 3" }));
    await waitFor(() => expect(runs).toHaveLength(1));
    expect(runs[0]!.question!.heading).toBe("Accept 3 offers for 17 tez in all?");
    expect(await entrypoints(runs[0]!)).toEqual(["accept_held", "accept_held", "accept_held"]);
    await waitFor(() => expect(api.refreshed).toEqual([["66f1c0ffee0000000000aa01", "ooHash", [7, 5]], ["66f1c0ffee0000000000aa02", "ooHash", [6]]]));
  });

  test("declined in one call; more offers than copies can't be accepted, in words, with nothing sent", async () => {
    api.artworks = two();
    const { runs } = setup();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select the 5 tez offer on Muse" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select the 9 tez offer on Dune" }));
    fireEvent.click(screen.getByRole("button", { name: "Decline 2" }));
    await waitFor(() => expect(runs).toHaveLength(1));
    const calls = await runs[0]!.calls();
    expect(calls.map((entry) => [entry.entrypoint, entry.args])).toEqual([["decline", ["7", "6"]]]);
    cleanup();

    api.artworks = [artwork({ held: 1, offers: [offer(7, 5), offer(5, 3)] })];
    const second = setup();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select all offers" }));
    fireEvent.click(screen.getByRole("button", { name: "Accept 2" }));
    await waitFor(() => expect(second.setFeedback).toHaveBeenCalledWith({ type: "err", text: "Not accepted: “Muse” has 1 copy left for 2 offers." }));
    expect(second.runs).toEqual([]);
  });
});
