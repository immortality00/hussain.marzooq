// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { revealFocus } from "@/lib/client/list-return";
import { useRevealFocus } from "@/hooks/useRevealFocus";

// An alert's link (`?focus=`) brings its section or row into view — the address keeps it, so it stays outlined — waiting
// for a row that appears only once the chain is read, and falling back to its section, marked, when the row never comes.

const scrolled = vi.fn();

function target(id: string) {
  const element = document.createElement("div");
  element.setAttribute("data-focus-target", id);
  document.body.append(element);
  return element;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = scrolled;
});

afterEach(() => {
  document.body.innerHTML = "";
  scrolled.mockReset();
});

describe("revealFocus", () => {
  test("brings the target into view (its outline is the page's own); false when it isn't there", () => {
    const row = target("payout");
    expect(revealFocus("payout")).toBe(true);
    expect(scrolled).toHaveBeenCalledWith({ block: "center" });
    expect(row.classList.contains("hm-row-returned")).toBe(false);
    expect(revealFocus("guardian")).toBe(false);
  });

  test("`mark`: the fading mark, for a section shown in place of its row", () => {
    const section = target("wallets");
    expect(revealFocus("wallets", { mark: true })).toBe(true);
    expect(section.classList.contains("hm-row-returned")).toBe(true);
  });

  test("an id is compared as text, never read as a selector", () => {
    target("payout");
    expect(revealFocus('"], body, [x="')).toBe(false);
  });
});

describe("useRevealFocus", () => {
  test("waits for a row that appears once the chain is read; the address keeps it", () => {
    const { rerender } = renderHook(({ ready }) => useRevealFocus("payout", ready), { initialProps: { ready: false } });
    expect(scrolled).not.toHaveBeenCalled();
    const row = target("payout");
    rerender({ ready: true });
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(row.classList.contains("hm-row-returned")).toBe(false);
  });

  test("a row that never appears falls back to its section, marked; with no section, nothing", () => {
    const section = target("wallets");
    renderHook(() => useRevealFocus("admin", true, (focus) => (focus === "admin" ? "wallets" : null)));
    expect(section.classList.contains("hm-row-returned")).toBe(true);

    scrolled.mockReset();
    renderHook(() => useRevealFocus("unfinished", true, () => null));
    expect(scrolled).not.toHaveBeenCalled();
  });

  test("no focus, nothing to do", () => {
    target("payout");
    renderHook(() => useRevealFocus("", true));
    expect(scrolled).not.toHaveBeenCalled();
  });
});
