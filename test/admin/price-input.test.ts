// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PriceInput } from "@/components/admin/nft/PriceInput";

// Gate 2 (Hussain): a price below what's allowed shows right next to it. It waits for typing to pause, so a
// half-typed "1" on the way to "10" never flashes, and it leaves as soon as the price is fixed.
const LIMITS = { lowestMutez: 2_000_000, lowestName: "absolute minimum", minimumMutez: 5_000_000 };

function Field({ start = "" }: { start?: string }) {
  const [value, setValue] = useState(start);
  return createElement("div", null, createElement("label", { htmlFor: "price" }, "Price"), createElement(PriceInput, { id: "price", value, onChange: setValue, limits: LIMITS }));
}

const type = (value: string) => fireEvent.change(screen.getByLabelText("Price"), { target: { value } });
const note = () => screen.queryByRole("status")?.textContent ?? null;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PriceInput", () => {
  test("a refused price shows once typing pauses, marked invalid and described", () => {
    render(createElement(Field));
    type("1");
    expect(note()).toBeNull();
    act(() => vi.advanceTimersByTime(600));
    expect(note()).toBe("Not allowed: below the absolute minimum of 2 tez.");
    const input = screen.getByLabelText("Price");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(screen.getByRole("status").id);
  });

  test("it leaves at once when the price is fixed, and a half-typed price never flashes", () => {
    render(createElement(Field));
    type("1");
    act(() => vi.advanceTimersByTime(600));
    type("10");
    expect(note()).toBeNull();
    type("1");
    expect(note()).toBeNull();
    type("12");
    act(() => vi.advanceTimersByTime(600));
    expect(note()).toBeNull();
  });

  test("below the minimum price is a warning, not invalid; leaving the field shows it at once", () => {
    render(createElement(Field));
    type("3");
    fireEvent.blur(screen.getByLabelText("Price"));
    expect(note()).toBe("Below the minimum price of 5 tez.");
    expect(screen.getByLabelText("Price").getAttribute("aria-invalid")).toBeNull();
  });

  test("a stored price already below the minimum says so when the form opens", () => {
    render(createElement(Field, { start: "4" }));
    expect(note()).toBe("Below the minimum price of 5 tez.");
  });
});
