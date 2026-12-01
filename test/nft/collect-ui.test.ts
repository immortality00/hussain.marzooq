// @vitest-environment jsdom
import { createElement } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ChainProgress } from "@/components/shared/chain-progress/ChainProgress";
import { NftOwnedBadge } from "@/components/nft/collect/NftOwnedBadge";
import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { forgetCollector, readCollector, rememberCollector } from "@/lib/client/collector-wallet";
import { linesInOrder, PROGRESS_LINE_MS } from "@/lib/nft/progress-lines";

// NFT3c Gate 2: progress that stays on screen, the "You own" label, the wallet the page remembers.

const STEPS = [
  { key: "check", label: "the sale" },
  { key: "wallet", label: "your wallet" },
  { key: "chain", label: "the chain" },
];

beforeEach(() => {
  Element.prototype.animate = (() => ({}) as Animation) as typeof Element.prototype.animate;
  Element.prototype.getAnimations = () => [];
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("ChainProgress", () => {
  test("the step in words, its place, and a line from its pool that changes", () => {
    vi.useFakeTimers();
    const view = render(createElement(ChainProgress, { steps: STEPS, current: "wallet", text: "Waiting for your wallet…", pool: "wallet", seed: 0.3 }));
    expect(view.getByRole("status").textContent).toBe("Waiting for your wallet…");
    expect(view.container.textContent).toContain("02 / 03");
    const [first, second] = linesInOrder("wallet", 0.3);
    expect(view.container.textContent).toContain(first);
    act(() => {
      vi.advanceTimersByTime(PROGRESS_LINE_MS);
    });
    expect(view.container.textContent).toContain(second);
  });

  test("the blocks: the latest one while it waits, then the block it landed in and how many after it", () => {
    const waiting = render(createElement(ChainProgress, { steps: STEPS, current: "chain", text: "x", pool: "deliver", seed: 0.1, blocks: { level: null, head: 6_166_000, needed: 0 } }));
    expect(waiting.container.textContent).toContain("Latest block 6,166,000");
    waiting.unmount();
    const landed = render(createElement(ChainProgress, { steps: STEPS, current: "chain", text: "x", pool: "chain", seed: 0.1, blocks: { level: 6_166_006, head: 6_166_007, needed: 2 } }));
    expect(landed.container.textContent).toContain("In block 6,166,006 · 1 of 2");
  });
});

describe("NftOwnedBadge", () => {
  const text = (props: Parameters<typeof NftOwnedBadge>[0]) => render(createElement(NftOwnedBadge, props)).container.textContent;

  test("the card's and the window's words; nothing when the wallet holds none", () => {
    expect(text({ count: 2, single: false })).toBe("You own 2");
    expect(text({ count: 2, single: false, long: true })).toBe("You own 2 editions");
    expect(text({ count: 1, single: false, long: true })).toBe("You own 1 edition");
    expect(text({ count: 1, single: true })).toBe("You own it");
    expect(text({ count: 0, single: false })).toBe("");
    expect(text({ count: 0, single: false, collecting: true })).toBe("Collecting…");
  });
});

describe("AdminActionFeedback", () => {
  test("a step the chain is working on stays; an ordinary message goes after its few seconds", () => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
    const region = document.createElement("div");
    region.id = "admin-sticky-region";
    document.body.appendChild(region);
    const lasting = render(createElement(AdminActionFeedback, { feedback: { type: "info", text: "Waiting for the chain to confirm…", persist: true } }));
    const passing = render(createElement(AdminActionFeedback, { feedback: { type: "info", text: "Checking…" } }));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(document.body.textContent).toContain("Waiting for the chain to confirm…");
    expect(document.body.textContent).not.toContain("Checking…");
    lasting.unmount();
    passing.unmount();
  });
});

describe("the collector's wallet the page remembers", () => {
  test("a wallet address only; Disconnect forgets it", () => {
    rememberCollector("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq");
    expect(readCollector()).toBe("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq");
    rememberCollector("not a wallet");
    expect(readCollector()).toBe("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq");
    forgetCollector();
    expect(readCollector()).toBeNull();
    window.localStorage.setItem("hm.nft.wallet", "<script>");
    expect(readCollector()).toBeNull();
  });
});
