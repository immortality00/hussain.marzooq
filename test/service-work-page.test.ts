import { describe, expect, test } from "vitest";
import {
  defaultWorkPage,
  parseWorkPage,
  pickWorkLink,
  workLinkForCategory,
  workPagesOfTag,
} from "@/lib/service-work-page";

const ALL_ON = new Set(["photography", "videography"]);

describe("parseWorkPage", () => {
  test("reads a discipline and a tag slug", () => {
    expect(parseWorkPage("photography/fashion")).toEqual({ discipline: "photography", tag: "fashion" });
    expect(parseWorkPage("videography/yacht-parties")).toEqual({ discipline: "videography", tag: "yacht-parties" });
  });

  test("refuses anything else", () => {
    for (const value of [
      "",
      "fashion",
      "/photography/fashion",
      "photography/",
      "photography/fashion/extra",
      "nft/fashion",
      "dancing/fashion",
      "photography/Fashion",
      "photography/fash ion",
      "photography/../admin",
      `photography/${"a".repeat(120)}`,
      42,
      null,
      { discipline: "photography" },
    ]) {
      expect(parseWorkPage(value)).toBeNull();
    }
  });

  test("a tag's values cover both disciplines", () => {
    expect(workPagesOfTag("fashion")).toEqual(["photography/fashion", "videography/fashion"]);
  });
});

describe("the default destination", () => {
  test("is the category's main page", () => {
    expect(workLinkForCategory("photography")).toEqual({ href: "/photography", label: "See photos" });
    expect(workLinkForCategory("videography")).toEqual({ href: "/videography", label: "See videos" });
    expect(defaultWorkPage("videography")).toBe("videography");
  });

  test("a category with no page of its own falls back to Photography", () => {
    expect(workLinkForCategory("others")).toEqual({ href: "/photography", label: "See my work" });
    expect(defaultWorkPage("others")).toBe("photography");
  });
});

describe("pickWorkLink", () => {
  test("nothing chosen: the category's main page", () => {
    expect(pickWorkLink({ category: "videography", workPage: "", activePages: ALL_ON, tagPages: new Set() })).toEqual({
      href: "/videography",
      label: "See videos",
    });
  });

  test("a chosen tag page that shows work", () => {
    const link = pickWorkLink({
      category: "photography",
      workPage: "photography/fashion",
      activePages: ALL_ON,
      tagPages: new Set(["photography/fashion"]),
    });
    expect(link).toEqual({ href: "/photography/fashion", label: "See photos" });
  });

  test("the label follows the chosen page, not the service's category", () => {
    const link = pickWorkLink({
      category: "photography",
      workPage: "videography/dancing",
      activePages: ALL_ON,
      tagPages: new Set(["videography/dancing"]),
    });
    expect(link).toEqual({ href: "/videography/dancing", label: "See videos" });
  });

  test("a chosen tag page with no work (or a switched-off tag) falls back to the main page", () => {
    const link = pickWorkLink({
      category: "photography",
      workPage: "photography/fashion",
      activePages: ALL_ON,
      tagPages: new Set(["photography/portraits"]),
    });
    expect(link).toEqual({ href: "/photography", label: "See photos" });
  });

  test("a chosen page whose discipline is switched off falls back to the category's page", () => {
    const link = pickWorkLink({
      category: "photography",
      workPage: "videography/dancing",
      activePages: new Set(["photography"]),
      tagPages: new Set(["videography/dancing"]),
    });
    expect(link).toEqual({ href: "/photography", label: "See photos" });
  });

  test("no button when the category's own page is switched off too", () => {
    const link = pickWorkLink({
      category: "videography",
      workPage: "",
      activePages: new Set(["photography"]),
      tagPages: new Set(),
    });
    expect(link).toBeNull();
  });

  test("a broken stored value is ignored", () => {
    const link = pickWorkLink({
      category: "videography",
      workPage: "javascript:alert(1)",
      activePages: ALL_ON,
      tagPages: new Set(["javascript:alert(1)"]),
    });
    expect(link).toEqual({ href: "/videography", label: "See videos" });
  });
});
