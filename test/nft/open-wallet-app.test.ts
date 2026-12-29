// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, render, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AdminStickyRegion } from "@/components/admin/AdminStickyStack";
import { WalletFeedback } from "@/components/admin/nft/WalletFeedback";
import { ChainProgress } from "@/components/shared/chain-progress/ChainProgress";

// While a purchase waits in Kukai on the same phone, a button opens the app: the browser doesn't always switch by itself
// (Hussain's iPhone: "the call didn't reach kukai yet").

type App = { name: string; link: string };
const heard = vi.hoisted(() => ({ tell: (() => {}) as (app: { name: string; link: string } | null) => void }));
vi.mock("@/lib/client/tezos-wallet", () => ({
  onWalletAccount: () => {},
  onWaitingApp: (listener: (app: App | null) => void) => void (heard.tell = listener),
  hasStoredWallet: () => false,
}));

vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
afterEach(cleanup);

test("the way to the app is there while a request waits in it, and only then", () => {
  const steps = [{ key: "wallet", label: "Wallet" }];
  const view = render(createElement(ChainProgress, { steps, current: "wallet", text: "Waiting for your wallet…", pool: "wallet", seed: 1 }));
  expect(view.queryByRole("link")).toBeNull();

  act(() => heard.tell({ name: "Kukai", link: "kukai://" }));
  const link = view.getByRole("link", { name: "Open Kukai" });
  expect(link.getAttribute("href")).toBe("kukai://");
  // Opening an app is no page change: the page's transition leaves it alone.
  expect(link.hasAttribute("data-no-transition")).toBe(true);

  act(() => heard.tell(null));
  expect(view.queryByRole("link")).toBeNull();
});

test("the admin's message has it too: on mainnet the guardian signs on the iPhone", () => {
  const show = (text: string | null) =>
    createElement("div", null, createElement(AdminStickyRegion), createElement(WalletFeedback, { feedback: text ? { type: "info" as const, text, persist: true } : null }));
  const view = render(show(null));
  view.rerender(show("Waiting for your wallet…"));
  expect(view.getByRole("status").textContent).toContain("Waiting for your wallet…");
  expect(view.queryByRole("link")).toBeNull();

  act(() => heard.tell({ name: "Kukai", link: "kukai://" }));
  expect(within(view.getByRole("status")).getByRole("link", { name: "Open Kukai" }).getAttribute("href")).toBe("kukai://");

  // Signed: the message goes on to the chain, and the way to the app is gone.
  act(() => heard.tell(null));
  view.rerender(show("Waiting for the chain to confirm…"));
  expect(view.queryByRole("link")).toBeNull();
});
