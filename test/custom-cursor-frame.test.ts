// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CustomCursor } from "@/components/site/CustomCursor";

// A framed page (a map, a player, an interactive artwork) takes the mouse over: the site's page hears nothing while it is
// there. On the way in, Chrome sends one last ordinary move over the frame (its input router's "common ancestor" step) and
// every browser a mouseover; without both, the site's cursor stays drawn at the frame's edge beside the frame's own.

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: query.includes("pointer: fine"), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const over = (target: Element, type: string) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 20, clientY: 20 }));
const shown = () => [...document.querySelectorAll<HTMLElement>(".cursor-layer")].some((layer) => layer.style.opacity === "1");

test("the cursor steps aside over a frame and comes back beside it", () => {
  render(createElement("div", null, createElement("p"), createElement("iframe"), createElement(CustomCursor)));
  const [text, frame] = [document.querySelector("p")!, document.querySelector("iframe")!];
  over(text, "mousemove");
  expect(shown()).toBe(true);

  over(frame, "mouseover");
  expect(shown()).toBe(false);
  over(frame, "mousemove");
  expect(shown()).toBe(false);

  over(text, "mousemove");
  expect(shown()).toBe(true);
});
