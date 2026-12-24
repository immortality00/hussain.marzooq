// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ChainEdition, TokenChainState } from "@/lib/nft/token-state";

// Close and Retire wait while an offer on the artwork holds its maker's tez, and point to where offers are answered.

const api = vi.hoisted(() => ({ offers: [] as unknown[] }));
vi.mock("@/lib/client/nft-admin-api", () => ({ readTokenOffers: async () => ({ offers: api.offers, royalty: 1000 }) }));

import { NftEndEdition } from "@/app/admin/(protected)/media/components/nft/NftEndEdition";

const edition = { cap: 2, minted: 2, sold: 0, closed: false, retired: false, mintEnd: null, floorMutez: 1, historyCount: 0, commercialFloorMutez: null, commercial: false } as unknown as ChainEdition;
const offer = { id: 1, maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amountMutez: 1, expiry: "2099-01-01T00:00:00Z" };

function setup() {
  const act = vi.fn(async () => true);
  const showError = vi.fn();
  render(
    createElement(NftEndEdition, {
      mediaId: "66f1c0ffee0000000000aa01",
      title: "Muse",
      tokenId: 4,
      chain: { edition, sale: null, commercialPriceMutez: null } as unknown as TokenChainState,
      edition,
      panel: { busy: false, act } as never,
      ask: async () => true,
      showError,
    })
  );
  return { act, showError };
}

beforeEach(() => (api.offers = []));
afterEach(cleanup);

describe("Close edition and Retire", () => {
  test("off while an offer holds tez, saying why, with the way to Offers", async () => {
    api.offers = [offer];
    setup();
    await screen.findByText(/An offer on it still holds its maker's tez/);
    expect((screen.getByRole("button", { name: "Close edition" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Retire" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("link", { name: "Offers" }).getAttribute("href")).toBe("/admin/nft?chain=tezos&focus=offers");
  });

  test("an offer made since the panel was read stops it before the wallet opens", async () => {
    const { act, showError } = setup();
    const close = (await screen.findByRole("button", { name: "Close edition" })) as HTMLButtonElement;
    await waitFor(() => expect(close.disabled).toBe(false));
    api.offers = [offer];
    fireEvent.click(close);
    await waitFor(() => expect(showError).toHaveBeenCalledWith(expect.stringContaining("Not done: An offer on it still holds")));
    expect(act).not.toHaveBeenCalled();
  });

  test("with none, it goes to the wallet", async () => {
    const { act } = setup();
    const retire = (await screen.findByRole("button", { name: "Retire" })) as HTMLButtonElement;
    await waitFor(() => expect(retire.disabled).toBe(false));
    fireEvent.click(retire);
    await waitFor(() => expect(act).toHaveBeenCalled());
  });
});
