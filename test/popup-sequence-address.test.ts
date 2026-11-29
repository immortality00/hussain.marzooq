// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { usePopupSequence, type MorePages } from "@/components/shared/popup-sequence/usePopupSequence";
import { popupEntryOf } from "@/components/shared/popup-sequence/popup-address";

// Next.js's pathname follows the address the way its router does once a step has rendered.
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

const work = (n: number) => ({ id: `w${n}`, title: `Work ${n}`, href: `/photography/work-${n}` });
const WORKS = [work(1), work(2), work(3)];
const PAGE = { path: "/photography", title: "Photography — Hussain.Art" };
const popped = () => new Promise<void>((resolve) => window.addEventListener("popstate", () => resolve(), { once: true }));

beforeEach(() => {
  window.history.replaceState(null, "", "/photography");
  document.title = PAGE.title;
});

describe("a popup's address", () => {
  test("opening shows the work's address, moving on changes it in the same step, Close returns", async () => {
    const steps = window.history.length;
    const { result } = renderHook(() => usePopupSequence(WORKS));

    act(() => result.current.open(WORKS[0]));
    expect(window.location.pathname).toBe("/photography/work-1");
    expect(document.title).toBe("Work 1 — Hussain.Art");

    act(() => void result.current.nav?.step(1));
    await waitFor(() => expect(window.location.pathname).toBe("/photography/work-2"));
    expect(window.history.length).toBe(steps + 1);

    const back = popped();
    act(() => result.current.close());
    await back;
    expect(window.location.pathname).toBe("/photography");
    expect(result.current.active).toBeNull();
  });

  test("Back asks the open popup to close, and Forward opens the work again", async () => {
    const { result } = renderHook(() => usePopupSequence(WORKS));
    act(() => result.current.open(WORKS[2]));
    const asked = result.current.closeRequest;

    let back = popped();
    act(() => window.history.back());
    await back;
    await waitFor(() => expect(result.current.closeRequest).toBe(asked + 1));
    act(() => result.current.close());

    back = popped();
    act(() => window.history.forward());
    await back;
    await waitFor(() => expect(result.current.active?.id).toBe("w3"));
  });

  test("a work with no address keeps the page's", () => {
    const { result } = renderHook(() => usePopupSequence([{ id: "h", title: "Hidden", href: null }]));
    act(() => result.current.open({ id: "h", title: "Hidden", href: null }));

    expect(window.location.pathname).toBe("/photography");
    expect(popupEntryOf(window.history.state)).toBeNull();
  });
});

describe("a work's own page", () => {
  test("opens at the work, marking the step with the listing under it", async () => {
    window.history.replaceState(null, "", "/photography/work-9");
    const opened = { id: "w9", title: "Work 9", href: "/photography/work-9" };
    const { result } = renderHook(() => usePopupSequence(WORKS, { openAt: opened, page: PAGE }));

    expect(result.current.active?.id).toBe("w9");
    await waitFor(() =>
      expect(popupEntryOf(window.history.state)).toMatchObject({ base: "/photography", page: "/photography", pushed: false })
    );

    act(() => result.current.close());
    expect(window.location.pathname).toBe("/photography");
  });

  test("loads the list on until the work is in it, so previous / next work there too", async () => {
    window.history.replaceState(null, "", "/photography/work-9");
    const loadMore = vi.fn();
    const more: MorePages = { canLoadMore: true, isLoadingMore: false, failed: false, loadMore };
    const opened = { id: "w9", title: "Work 9", href: "/photography/work-9" };
    const { result, rerender } = renderHook(({ items }) => usePopupSequence(items, { more, openAt: opened, page: PAGE }), {
      initialProps: { items: WORKS },
    });

    await waitFor(() => expect(loadMore).toHaveBeenCalled());
    expect(result.current.nav?.hasPrevious).toBe(false);

    rerender({ items: [...WORKS, work(8), opened, work(10)] });
    expect(result.current.nav?.hasPrevious).toBe(true);
    expect(result.current.nav?.hasNext).toBe(true);
  });
});
