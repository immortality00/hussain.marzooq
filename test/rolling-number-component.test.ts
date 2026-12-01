// @vitest-environment jsdom
import { createElement } from "react";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { RollingNumber } from "@/components/shared/RollingNumber";
import { ROLL_MS, ROLL_STAGGER_MS } from "@/lib/rolling-number";

type Call = { keyframes: Keyframe[]; options: KeyframeAnimationOptions };

let calls: Call[] = [];
let reduce = false;

beforeEach(() => {
  calls = [];
  reduce = false;
  Element.prototype.animate = function (keyframes: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) {
    calls.push({ keyframes: keyframes as Keyframe[], options: options as KeyframeAnimationOptions });
    return {} as Animation;
  };
  Element.prototype.getAnimations = () => [];
  window.matchMedia = ((query: string) => ({ matches: reduce && query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate;
  delete (Element.prototype as Partial<Element>).getAnimations;
});

describe("RollingNumber", () => {
  test("the plain number for screen readers and the page's text; the rolling strips draw theirs with CSS", () => {
    const { container } = render(createElement(RollingNumber, { value: 27 }));
    expect(container.querySelector(".sr-only")?.textContent).toBe("27");
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(container.textContent).toBe("27");
  });

  test("never rolls on its first render", () => {
    render(createElement(RollingNumber, { value: 7 }));
    expect(calls).toEqual([]);
  });

  test("a new value rolls only the digits that changed, the ones first, 100 ms apart", () => {
    const view = render(createElement(RollingNumber, { value: 19 }));
    view.rerender(createElement(RollingNumber, { value: 20 }));
    expect(calls.map((call) => call.options)).toEqual([
      { duration: ROLL_MS, delay: ROLL_STAGGER_MS, fill: "backwards" },
      { duration: ROLL_MS, delay: 0, fill: "backwards" },
    ]);
    view.rerender(createElement(RollingNumber, { value: 21 }));
    expect(calls).toHaveLength(3);
    expect(calls[2].options.delay).toBe(0);
  });

  test("under reduced motion the number changes at once", () => {
    reduce = true;
    const view = render(createElement(RollingNumber, { value: 7 }));
    view.rerender(createElement(RollingNumber, { value: 8 }));
    expect(calls).toEqual([]);
    expect(view.container.querySelector(".sr-only")?.textContent).toBe("8");
  });
});
