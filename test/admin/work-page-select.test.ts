// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

const tags = [
  { id: "1", label: "Fashion", slug: "fashion", description: "", isActive: true, order: 0, mediaCount: 9, pages: ["photography"] },
  { id: "2", label: "Dancing", slug: "dancing", description: "", isActive: true, order: 1, mediaCount: 9, pages: ["videography"] },
  { id: "3", label: "Shows", slug: "shows", description: "", isActive: false, order: 2, mediaCount: 9, pages: ["videography"] },
  { id: "4", label: "Empty", slug: "empty", description: "", isActive: true, order: 3, mediaCount: 0, pages: [] },
];

vi.mock("@/hooks/useAdminData", () => ({ useAdminSlice: () => [tags, () => undefined] }));

import { WorkPageSelect } from "@/app/admin/(protected)/services/components/WorkPageSelect";

afterEach(cleanup);

const select = () => screen.getByRole("combobox", { name: "See photos / videos goes to" }) as HTMLSelectElement;
const optionTexts = () => Array.from(select().options).map((option) => option.text);

describe("WorkPageSelect", () => {
  test("offers the category's main page first, then the tag pages that show work, as category/slug", () => {
    render(createElement(WorkPageSelect, { category: "videography", value: "", onChange: () => undefined }));

    expect(optionTexts()).toEqual(["videography (default)", "photography/fashion", "videography/dancing"]);
    expect(select().value).toBe("");
    expect(within(select()).getByRole("group", { name: "Photography" })).toBeTruthy();
    expect(within(select()).getByRole("group", { name: "Videography" })).toBeTruthy();
  });

  test("a switched-off tag, or one with no public work, isn't offered", () => {
    render(createElement(WorkPageSelect, { category: "photography", value: "", onChange: () => undefined }));
    expect(optionTexts()).not.toContain("videography/shows");
    expect(optionTexts().some((text) => text.includes("empty"))).toBe(false);
  });

  test("a saved page that no longer shows work stays selected, marked", () => {
    render(createElement(WorkPageSelect, { category: "photography", value: "videography/shows", onChange: () => undefined }));
    expect(select().value).toBe("videography/shows");
    expect(optionTexts()).toContain("videography/shows (no page)");
  });

  test("choosing a page reports it", () => {
    const onChange = vi.fn();
    render(createElement(WorkPageSelect, { category: "others", value: "", onChange }));
    expect(optionTexts()[0]).toBe("photography (default)");
    fireEvent.change(select(), { target: { value: "photography/fashion" } });
    expect(onChange).toHaveBeenCalledWith("photography/fashion");
  });
});
