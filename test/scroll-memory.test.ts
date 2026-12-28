// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { pushPopupAddress, replacePopupAddress } from "@/components/shared/popup-sequence/popup-address";
import { ScrollMemory } from "@/components/site/ScrollMemory";
import { resetScrollPositions, saveScroll } from "@/lib/client/scroll-positions";

// Back puts a page where it was left — except out of a popup, which leaves the page at the card it ended on. A slow phone
// can press Back before React has drawn the popup's address: the page then jumped to where the popup was opened.

const next = vi.hoisted(() => ({ pathname: "/photography" }));
vi.mock("next/navigation", () => ({ usePathname: () => next.pathname }));

/** The browser's list of steps (jsdom has none), as far as the page reads it. */
const navigation = Object.assign(new EventTarget(), { currentEntry: { key: "page" }, entries: () => [] });
const scrolled = vi.fn();

const at = (y: number) => vi.spyOn(window, "scrollY", "get").mockReturnValue(y);
async function back(toKey: string) {
  const popped = new Promise<void>((resolve) => window.addEventListener("popstate", () => resolve(), { once: true }));
  navigation.dispatchEvent(Object.assign(new Event("navigate"), { navigationType: "traverse" }));
  navigation.currentEntry = { key: toKey };
  window.history.back();
  await popped;
}

beforeEach(() => {
  vi.stubGlobal("navigation", navigation);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(window, "scrollTo").mockImplementation(scrolled as typeof window.scrollTo);
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([]);
  resetScrollPositions();
  scrolled.mockClear();
  next.pathname = "/photography";
  navigation.currentEntry = { key: "page" };
  window.history.replaceState(null, "", "/photography");
  at(0);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("Back out of a popup that moved on, before React has drawn its address: the page stays at the card it ended on", async () => {
  render(createElement(ScrollMemory));
  navigation.currentEntry = { key: "popup" };
  pushPopupAddress("/photography/dune", "Dune");
  replacePopupAddress("/photography/sea", "Sea");
  at(1097); // the popup brought its last card into view

  await back("page");
  expect(window.location.pathname).toBe("/photography");
  expect(scrolled).not.toHaveBeenCalled();
});

test("Back from another page: the page is put where it was left, once it is on screen", async () => {
  saveScroll("page", 640);
  window.history.pushState(null, "", "/about");
  Object.assign(next, { pathname: "/about" });
  navigation.currentEntry = { key: "about" };
  const view = render(createElement(ScrollMemory));

  await back("page");
  expect(scrolled).not.toHaveBeenCalled(); // still the other page: Next.js draws the returning one a moment later
  next.pathname = "/photography";
  view.rerender(createElement(ScrollMemory));
  expect(scrolled).toHaveBeenLastCalledWith(0, 640);
});
