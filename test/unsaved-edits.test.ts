// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasUnsavedEdits, leaveWithoutAsking, leavingWithoutAsking } from "@/lib/client/unsaved-edits";
import { formChanged } from "@/lib/form-changed";
import { useUnsavedEdits } from "@/hooks/useUnsavedEdits";
import { useConfirmDiscard } from "@/components/admin/choice-dialog/useDiscardChanges";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("unsaved edits, for a pull to refresh to ask about", () => {
  it("counts a screen while it is dirty, and lets go once saved or closed", () => {
    expect(hasUnsavedEdits()).toBe(false);
    const screen = renderHook(({ dirty }) => useUnsavedEdits(dirty), { initialProps: { dirty: false } });
    expect(hasUnsavedEdits()).toBe(false);
    screen.rerender({ dirty: true });
    expect(hasUnsavedEdits()).toBe(true);
    screen.rerender({ dirty: false });
    expect(hasUnsavedEdits()).toBe(false);
    screen.rerender({ dirty: true });
    screen.unmount();
    expect(hasUnsavedEdits()).toBe(false);
  });

  it("stays unsaved while any one screen is", () => {
    const first = renderHook(() => useUnsavedEdits(true));
    const second = renderHook(() => useUnsavedEdits(true));
    first.unmount();
    expect(hasUnsavedEdits()).toBe(true);
    second.unmount();
    expect(hasUnsavedEdits()).toBe(false);
  });

  it("covers every editor that already asks “Discard your changes?”", () => {
    const editor = renderHook(({ dirty }) => useConfirmDiscard(dirty), { initialProps: { dirty: true } });
    expect(hasUnsavedEdits()).toBe(true);
    editor.rerender({ dirty: false });
    expect(hasUnsavedEdits()).toBe(false);
  });

  it("lets a confirmed reload pass the browser's own prompt, for a moment only", () => {
    vi.useFakeTimers();
    expect(leavingWithoutAsking()).toBe(false);
    leaveWithoutAsking();
    expect(leavingWithoutAsking()).toBe(true);
    vi.advanceTimersByTime(5001);
    expect(leavingWithoutAsking()).toBe(false);
  });
});

describe("whether a form changed", () => {
  it("compares the values, not the objects", () => {
    expect(formChanged({ name: "Ada", tags: ["a"] }, { name: "Ada", tags: ["a"] })).toBe(false);
    expect(formChanged({ name: "Ada ", tags: ["a"] }, { name: "Ada", tags: ["a"] })).toBe(true);
    expect(formChanged({ name: "Ada", tags: ["a", "b"] }, { name: "Ada", tags: ["a"] })).toBe(true);
    expect(formChanged({ isActive: false }, { isActive: true })).toBe(true);
  });
});
