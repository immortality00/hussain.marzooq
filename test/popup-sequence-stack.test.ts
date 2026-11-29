// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { usePopupSequence } from "@/components/shared/popup-sequence/usePopupSequence";
import { isExhibitionAddress } from "@/lib/exhibition-address";

// Next.js's pathname follows the address the way its router does once a step has rendered.
vi.mock("next/navigation", () => ({ usePathname: () => window.location.pathname }));

type Work = { id: string; title: string; href: string };
const DUNE: Work = { id: "dune", title: "Dune", href: "/photography/dune" };
const SEA: Work = { id: "sea", title: "Sea", href: "/photography/sea" };
const CITIES = [{ id: "paris", title: "Exhibitions in Paris, France", href: "/exhibition/paris", works: [DUNE, SEA] }];
const NO_WORKS: Work[] = [];
const popped = () => new Promise<void>((resolve) => window.addEventListener("popstate", () => resolve(), { once: true }));

// The globe's two popups: a city's window, and a work opened in it.
function useGlobe() {
  const city = usePopupSequence(CITIES, { ownsAddress: isExhibitionAddress });
  const work = usePopupSequence(city.active?.works ?? NO_WORKS);
  return { city, work };
}

beforeEach(() => window.history.replaceState(null, "", "/"));

describe("a work opened in an exhibition city's window", () => {
  test("Back closes the work, then the city, one at a time", async () => {
    const { result } = renderHook(useGlobe);
    act(() => result.current.city.open(CITIES[0]));
    act(() => result.current.work.open(DUNE));
    expect(window.location.pathname).toBe("/photography/dune");
    const cityAsked = result.current.city.closeRequest;
    const workAsked = result.current.work.closeRequest;

    let back = popped();
    act(() => window.history.back());
    await back;
    await waitFor(() => expect(result.current.work.closeRequest).toBe(workAsked + 1));
    expect(result.current.city.closeRequest).toBe(cityAsked);
    act(() => result.current.work.close());
    expect(window.location.pathname).toBe("/exhibition/paris");

    back = popped();
    act(() => window.history.back());
    await back;
    await waitFor(() => expect(result.current.city.closeRequest).toBe(cityAsked + 1));
    expect(window.location.pathname).toBe("/");
  });

  test("coming Back to the work's step from another page opens the city and the work again", () => {
    const first = renderHook(useGlobe);
    act(() => first.result.current.city.open(CITIES[0]));
    act(() => first.result.current.work.open(SEA));
    // A page opened from the work, then Back: the homepage mounts again at the work's step.
    first.unmount();
    const again = renderHook(useGlobe);

    expect(again.result.current.city.active?.id).toBe("paris");
    expect(again.result.current.work.active?.id).toBe("sea");
  });
});
