// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { rememberVisit, visitSource } from "@/lib/client/visit-source";

// The browser side of LEAD1: the visit's first page is recorded once per tab, and only in the tab.

function arrive(path: string, referrer: string) {
  window.history.replaceState(null, "", path);
  Object.defineProperty(document, "referrer", { value: referrer, configurable: true });
}

beforeEach(() => {
  sessionStorage.clear();
});

describe("rememberVisit", () => {
  test("records the first page and keeps it through later pages", () => {
    arrive("/services/portraits?utm_source=chatgpt.com", "https://chatgpt.com/c/abc");
    rememberVisit();
    arrive("/contact", "https://www.google.com/");
    rememberVisit();

    expect(visitSource()).toEqual({
      referrerHost: "chatgpt.com",
      landingPath: "/services/portraits",
      utmSource: "chatgpt.com",
      utmMedium: null,
      utmCampaign: null,
    });
  });

  test("a page reached from the site itself has no referring site", () => {
    arrive("/about", `${window.location.origin}/`);
    rememberVisit();
    expect(visitSource()?.referrerHost).toBeNull();
  });

  test("with no record, there is no source", () => {
    expect(visitSource()).toBeNull();
  });
});
