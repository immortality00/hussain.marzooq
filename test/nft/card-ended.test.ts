// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import NftCard from "@/components/nft/NftCard";
import { displayStatus, isStamped, statusGroup, statusLabel } from "@/components/nft/lib";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// An open edition's end on its card (Hussain, NFT3g Gate 2): a bold timer with seconds while it runs, and from
// the second it passes an "Ended" stamp like the Sold one, the Buy gone, with no reload.

const NOW = Date.parse("2026-12-11T10:00:00.000Z");
const END = "2026-12-11T10:00:03.000Z";

function openEdition(status: PublicNftItem["nft"]["status"] = "available"): PublicNftItem {
  return {
    id: "64b0000000000000000c0115",
    title: "Open Test",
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
    href: "/nft/open-test",
    play: null,
    nft: { price: 3, currency: "XTZ", editionType: "open", editionsTotal: null, editionsRemaining: null, openUntil: END, status, marketplaceUrl: null },
    token: {
      collectHere: true,
      state: status === "available" ? "available" : "ended",
      priceMutez: 3_000_000,
      facts: {
        edition: { cap: null, minted: 4, sold: 4, closed: false, mintEnd: END, floorMutez: 1, retired: false, historyCount: 0, commercialFloorMutez: null, commercial: false },
        sale: { priceMutez: 3_000_000, start: "2026-12-11T09:00:00.000Z", end: null, maxPerWallet: 2, paused: false },
        commercialPriceMutez: null,
        salesPaused: false,
      },
    } as unknown as PublicNftItem["token"],
  };
}

/** The flipped card's Price row (the face draws the same price). */
const priceOf = (root: HTMLElement) =>
  [...root.querySelectorAll("dt")].find((node) => node.textContent === "Price")?.nextElementSibling?.textContent?.trim();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("an open edition's end on its card", () => {
  test("a bold timer with seconds, then an Ended stamp at the second it passes", () => {
    const view = render(createElement(NftCard, { item: openEdition(), onOpen: () => {} }));
    act(() => vi.advanceTimersByTime(1_000));
    const timers = [...view.container.querySelectorAll("span.font-semibold, dd.font-semibold")].map((node) => node.textContent);
    expect(timers).toContain("00:00:02");
    expect(view.container.textContent).toContain("Ends in");
    expect(view.container.textContent).not.toContain("Ended");
    expect(priceOf(view.container)).toBe("3");

    act(() => vi.advanceTimersByTime(3_000));
    const stamp = view.container.querySelector("span.rotate-\\[-14deg\\]");
    expect(stamp?.textContent).toBe("Ended");
    expect(view.container.textContent).not.toContain("Ends in");
    expect(view.container.textContent).not.toMatch(/Available/);
    expect(view.getAllByText("Inquire")).toHaveLength(1);
    expect(view.queryByText("Buy")).toBeNull();
    // Its own price goes with the sale: no price it can still be collected at.
    expect(priceOf(view.container)).toBe("–");
  });

  test("rendered after it closed: Ended from the first paint, never Sold", () => {
    vi.setSystemTime(Date.parse(END) + 60_000);
    const view = render(createElement(NftCard, { item: openEdition("sold"), onOpen: () => {} }));
    expect(view.container.querySelector("span.rotate-\\[-14deg\\]")?.textContent).toBe("Ended");
    expect(view.container.textContent).not.toContain("Sold");
  });
});

describe("an ended open edition's status", () => {
  test("reads Ended, files under Sold, and is stamped", () => {
    expect(displayStatus(openEdition("sold"))).toBe("ended");
    expect(statusLabel("ended")).toBe("Ended");
    expect(statusGroup("ended")).toBe("sold");
    expect(isStamped("ended")).toBe(true);
    expect(isStamped("available")).toBe(false);
    // A limited or 1/1 edition is Sold once it sells out; closed (or its sale over) before that, it has ended.
    const limited: PublicNftItem = { ...openEdition("sold"), nft: { ...openEdition("sold").nft, editionType: "limited" } };
    expect(displayStatus({ ...limited, token: { ...limited.token!, state: "sold-out" } })).toBe("sold");
    expect(displayStatus(limited)).toBe("ended");
  });
});
