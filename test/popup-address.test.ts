// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { itemAtAddress } from "@/components/shared/popup-sequence/usePopupAddress";
import {
  forgetPopupAddress,
  isPopupStep,
  isPopupStepOn,
  isReturnToPageUnderPopup,
  leavePopupAddress,
  markPopupArrival,
  pagePathFor,
  popupEntryOf,
  pushPopupAddress,
  replacePopupAddress,
  showPageAddress,
} from "@/components/shared/popup-sequence/popup-address";

const PAGE_TITLE = "Photography — Hussain.Art";
const HOME_TITLE = "Hussain.Art";
const popped = () => new Promise<void>((resolve) => window.addEventListener("popstate", () => resolve(), { once: true }));

beforeEach(() => {
  window.history.replaceState(null, "", "/photography");
  document.title = PAGE_TITLE;
});

describe("a work opened on a page", () => {
  test("adds one history step at the work's address, and moving on keeps that step", () => {
    const steps = window.history.length;
    pushPopupAddress("/photography/dune", "Dune — Hussain.Art");

    expect(window.history.length).toBe(steps + 1);
    expect(window.location.pathname).toBe("/photography/dune");
    expect(document.title).toBe("Dune — Hussain.Art");
    expect(popupEntryOf(window.history.state)).toEqual({
      base: "/photography",
      baseTitle: PAGE_TITLE,
      page: "/photography",
      pageTitle: PAGE_TITLE,
      pushed: true,
    });

    replacePopupAddress("/photography/sea", "Sea — Hussain.Art");
    expect(window.history.length).toBe(steps + 1);
    expect(window.location.pathname).toBe("/photography/sea");
    expect(pagePathFor("/photography/sea")).toBe("/photography");
  });

  test("Close goes back to the page, with its title; the page is the page all along", async () => {
    pushPopupAddress("/photography/dune", "Dune — Hussain.Art");
    const back = popped();
    leavePopupAddress("/photography/dune");
    await back;

    expect(window.location.pathname).toBe("/photography");
    expect(document.title).toBe(PAGE_TITLE);
    // Next.js still renders the work's address for a moment after Back: it is still the page.
    expect(pagePathFor("/photography/dune")).toBe("/photography");
    expect(pagePathFor("/about")).toBe("/about");
    expect(isReturnToPageUnderPopup("/photography/dune", "/photography")).toBe(true);
  });

  test("Close does nothing once the popup's address has gone (Back closed it already)", () => {
    const steps = window.history.length;
    leavePopupAddress("/photography/dune");
    expect(window.history.length).toBe(steps);
    expect(window.location.pathname).toBe("/photography");
  });

  test("the page under a popup stays where it is between the two, and a new page never reads the old address", async () => {
    pushPopupAddress("/photography/dune", "Dune — Hussain.Art");
    expect(isPopupStep("/photography", "/photography/dune")).toBe(true);
    expect(isPopupStep("/people/lina", "/photography/dune")).toBe(false);

    const works = [{ id: "d", title: "Dune", href: "/photography/dune" }];
    expect(itemAtAddress(works, "/photography/dune")?.id).toBe("d");
    // Next.js renders a page reached from the popup before the browser's address moves.
    expect(itemAtAddress(works, "/people/lina")).toBeNull();

    const back = popped();
    window.history.back();
    await back;
    expect(isPopupStep("/photography/dune", "/photography")).toBe(true);
  });

  test("a work with no address of its own shows the page's, still the popup's step", () => {
    pushPopupAddress("/photography/dune", "Dune — Hussain.Art");
    showPageAddress();

    expect(window.location.pathname).toBe("/photography");
    expect(popupEntryOf(window.history.state)?.pushed).toBe(true);
  });
});

describe("a work opened in an exhibition city's window (stacked popups)", () => {
  test("steps over the city's step; Back returns to the city, then to the homepage", async () => {
    window.history.replaceState(null, "", "/");
    document.title = HOME_TITLE;
    pushPopupAddress("/exhibition/paris", "Exhibitions in Paris, France — Hussain.Art");
    pushPopupAddress("/photography/dune", "Dune — Hussain.Art");

    expect(popupEntryOf(window.history.state)).toEqual({
      base: "/",
      baseTitle: HOME_TITLE,
      page: "/exhibition/paris",
      pageTitle: "Exhibitions in Paris, France — Hussain.Art",
      pushed: true,
    });
    expect(pagePathFor("/photography/dune")).toBe("/");
    expect(isPopupStepOn("/")).toBe(true);
    const cities = [{ id: "p", title: "Exhibitions in Paris", href: "/exhibition/paris" }];
    expect(itemAtAddress(cities, "/photography/dune")?.id).toBe("p");

    let back = popped();
    leavePopupAddress("/photography/dune");
    await back;
    expect(window.location.pathname).toBe("/exhibition/paris");
    expect(document.title).toBe("Exhibitions in Paris, France — Hussain.Art");
    expect(isPopupStep("/photography/dune", "/exhibition/paris")).toBe(true);

    back = popped();
    leavePopupAddress("/exhibition/paris");
    await back;
    expect(window.location.pathname).toBe("/");
    expect(document.title).toBe(HOME_TITLE);
  });
});

describe("arriving at a popup's own address", () => {
  test("marks the step with the page under it, and Close puts the page in its place", () => {
    window.history.replaceState(null, "", "/photography/dune");
    const steps = window.history.length;
    markPopupArrival("/photography/dune", "Dune — Hussain.Art", { path: "/photography", title: PAGE_TITLE });

    expect(window.history.length).toBe(steps);
    expect(popupEntryOf(window.history.state)).toMatchObject({ base: "/photography", page: "/photography", pushed: false });
    expect(isReturnToPageUnderPopup("/photography/dune", "/photography")).toBe(false);

    leavePopupAddress("/photography/dune");
    expect(window.location.pathname).toBe("/photography");
    expect(document.title).toBe(PAGE_TITLE);
    expect(popupEntryOf(window.history.state)).toBeNull();
  });

  test("a step left at a popup's address with nothing to show it becomes what was under it", () => {
    window.history.replaceState(null, "", "/photography/gone");
    markPopupArrival("/photography/gone", "Gone — Hussain.Art", { path: "/photography", title: PAGE_TITLE });
    forgetPopupAddress();

    expect(window.location.pathname).toBe("/photography");
    expect(popupEntryOf(window.history.state)).toBeNull();
  });
});
