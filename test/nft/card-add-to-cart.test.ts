// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CollectProvider } from "@/components/nft/collect/CollectProvider";
import NftCard from "@/components/nft/NftCard";
import { cartLinesOf } from "@/lib/client/nft-cart";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { nftFieldsFromChain, type ChainFacts } from "@/lib/nft/token-state";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// On a phone the card never flips to its buttons, so its face adds to the cart by itself (Hussain: "an option in mobile
// view to add the nft to cart without opening it"). Which screens show it is CSS (the no-flip variant): e2e/nft-collect.

const NOW = Date.parse("2026-12-28T09:00:00Z");
const ID = "64b0000000000000000c0115";
const CART = `hm.nft.cart.${TEZOS_CONTRACTS.collection}`;

/** An artwork as the page renders it from the chain's facts. */
function edition({ cap = 5, sold = 0, maxPerWallet = 2, paused = false }: { cap?: number; sold?: number; maxPerWallet?: number; paused?: boolean } = {}): PublicNftItem {
  const facts: ChainFacts = {
    edition: { cap, minted: cap, sold, closed: false, mintEnd: null, floorMutez: 1, retired: false, historyCount: 0, commercialFloorMutez: null, commercial: false },
    sale: { priceMutez: 3_000_000, start: "2026-12-27T09:00:00.000Z", end: null, maxPerWallet, paused },
    commercialPriceMutez: null,
    salesPaused: false,
  };
  const { state, ...nft } = nftFieldsFromChain(facts as Parameters<typeof nftFieldsFromChain>[0], new Date(NOW));
  return {
    id: ID,
    title: "Dune",
    description: null,
    location: null,
    event: null,
    year: null,
    tags: [],
    people: [],
    categories: ["nft"],
    appearances: [],
    mediaUrl: null,
    mediaType: "image",
    href: "/nft/dune",
    play: null,
    nft: { ...nft, currency: "XTZ", editionType: cap === 1 ? "1/1" : "limited", marketplaceUrl: null },
    token: { collectHere: true, tokenId: 1, state, priceMutez: 3_000_000, facts } as unknown as PublicNftItem["token"],
  };
}

function page(item: PublicNftItem) {
  const onOpen = vi.fn();
  const card = createElement(NftCard, { item, onOpen });
  const view = render(createElement(CollectProvider, { onFresh: () => {} } as unknown as Parameters<typeof CollectProvider>[0], card));
  act(() => vi.advanceTimersByTime(1_000)); // the page's clock starts once it is on screen
  return { view, onOpen, bag: () => view.queryByRole("button", { name: "Add Dune to the cart" }) as HTMLButtonElement | null };
}
const cart = () => cartLinesOf(window.localStorage.getItem(CART));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the bag on an NFT card", () => {
  test("adds one copy a tap without opening the artwork, says so, and stops at the wallet's limit", () => {
    const { view, onOpen, bag } = page(edition());
    fireEvent.click(bag()!);
    expect(cart()).toEqual([{ id: ID, quantity: 1, commercial: false }]);
    expect(view.getByRole("status").textContent).toBe("In cart: 1 copy.");
    fireEvent.click(bag()!);
    expect(cart()).toEqual([{ id: ID, quantity: 2, commercial: false }]);
    expect(bag()!.disabled).toBe(true);
    expect(onOpen).not.toHaveBeenCalled();
  });

  test("a 1/1 goes in once", () => {
    const { view, bag } = page(edition({ cap: 1 }));
    fireEvent.click(bag()!);
    expect(view.getByRole("status").textContent).toBe("In cart.");
    expect(bag()!.disabled).toBe(true);
  });

  test("is no part of the button that opens the artwork, so both can be reached", () => {
    const { view, bag } = page(edition());
    expect(view.getByRole("button", { name: "View Dune" }).contains(bag())).toBe(false);
  });

  test("isn't there for an artwork that can't be bought here now", () => {
    expect(page(edition({ sold: 5 })).bag()).toBeNull();
    cleanup();
    expect(page(edition({ paused: true })).bag()).toBeNull();
  });
});
