// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { createElement, type ComponentProps } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { ModalPortal } from "@/components/shared/ModalPortal";

// A window gives focus back to what opened it when it closes — unless another window opened as it closed (the
// cart, opened from an artwork's window): then the focus stays in that one.

const button = (label: string, autofocus = false) => createElement("button", { type: "button", ...(autofocus ? { "data-autofocus": "" } : {}) }, label);
// Its button goes in as the child argument (React's own way), so the props are cast to the full shape.
const windowWith = (label: string) =>
  createElement(ModalPortal, { onClose: () => {}, label } as ComponentProps<typeof ModalPortal>, button(`${label} close`, true));
const page = (shown: { artwork: boolean; cart: boolean }) =>
  createElement("div", null, button("Card"), shown.artwork ? windowWith("Artwork") : null, shown.cart ? windowWith("Cart") : null);

const focused = () => document.activeElement?.textContent;

afterEach(() => cleanup());

describe("focus when a window closes", () => {
  test("it goes back to what opened the window", () => {
    const view = render(page({ artwork: false, cart: false }));
    (view.getByText("Card") as HTMLButtonElement).focus();
    act(() => view.rerender(page({ artwork: true, cart: false })));
    expect(focused()).toBe("Artwork close");
    act(() => view.rerender(page({ artwork: false, cart: false })));
    expect(focused()).toBe("Card");
  });

  test("it stays in a window that opened as this one closed", () => {
    const view = render(page({ artwork: false, cart: false }));
    (view.getByText("Card") as HTMLButtonElement).focus();
    act(() => view.rerender(page({ artwork: true, cart: false })));
    act(() => view.rerender(page({ artwork: true, cart: true })));
    expect(focused()).toBe("Cart close");
    act(() => view.rerender(page({ artwork: false, cart: true })));
    expect(focused()).toBe("Cart close");
  });
});
