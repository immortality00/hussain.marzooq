// @vitest-environment jsdom
import { createElement, Fragment, useLayoutEffect, type RefObject } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { useLatest } from "@/hooks/useLatest";

// The value a later part of the page reads from the ref while React is still committing a render
// (its layout effects): the same moment the new DOM is already in place, so a key press or click
// that reacts to what is on screen can arrive. A ref filled in a passive effect still holds the old
// value then — that dropped the popup's ← when Previous had just turned on (e2e/work-address.spec.ts).
const box: { latest: RefObject<number> | null; seenDuringCommit: number[] } = { latest: null, seenDuringCommit: [] };
const keep = (ref: RefObject<number>) => {
  box.latest = ref;
};

function Holder({ value }: { value: number }) {
  const ref = useLatest(value);
  useLayoutEffect(() => keep(ref));
  return null;
}

function LaterReader() {
  useLayoutEffect(() => {
    box.seenDuringCommit.push(box.latest!.current);
  });
  return null;
}

const page = (value: number) => createElement(Fragment, null, createElement(Holder, { value }), createElement(LaterReader));

afterEach(() => {
  cleanup();
  box.latest = null;
  box.seenDuringCommit = [];
});

describe("useLatest", () => {
  test("holds the new value as soon as the render is on screen, before passive effects run", () => {
    const { rerender } = render(page(1));
    rerender(page(2));
    rerender(page(3));
    expect(box.seenDuringCommit).toEqual([1, 2, 3]);
  });

  test("a listener added once reads the newest value", () => {
    const { rerender } = render(page(1));
    const read = () => box.latest!.current;
    rerender(page(5));
    expect(read()).toBe(5);
  });
});
