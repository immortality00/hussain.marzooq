import { describe, expect, test } from "vitest";
import { PER_GROUP, searchAdmin } from "@/components/admin/command/search-admin";
import { NAV_GROUPS, PHOTO_DETAILS_PATH, SCREENS } from "@/components/admin/nav-groups";
import type { AdminSnapshot } from "@/lib/server/admin-snapshot";

const media = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  event: null,
  location: null,
  people: [],
  categories: ["photography"],
  year: 2026,
  ...extra,
});

function data(overrides: Record<string, unknown> = {}) {
  return {
    media: { items: [media("m1", "Café Noir"), media("m2", "Dune", { people: ["Zoë Adams"] })] },
    blog: { posts: [{ id: "b1", title: "Notes from Paris", slug: "notes-from-paris", categoryLabel: "Stories", isPublished: false }] },
    people: [{ id: "p1", name: "Zoë Adams", slug: "zoe-adams" }],
    galleries: [{ id: "g1", title: "Paris lookbook", slug: "paris-lookbook", visibility: "public" }],
    services: [{ id: "s1", name: "Editorial", slug: "editorial", category: "photography", isActive: true, isArchived: false }],
    mediaTags: [{ id: "t1", label: "Paris", slug: "paris" }],
    testimonials: [{ id: "r1", name: "Sara", email: null, location: "Paris, France", review: "Lovely.", isApproved: true, suspectedSpam: false }],
    inquiries: [{ id: "i1", name: "Omar", email: "omar@example.com", serviceName: "Editorial", message: "Paris in May?" }],
    alerts: { open: [{ id: "a1", title: "New inquiry — Omar", body: "Paris in May?" }] },
    ...overrides,
  } as unknown as AdminSnapshot;
}

const groups = (results: ReturnType<typeof searchAdmin>) => [...new Set(results.map((result) => result.group))];

describe("admin search", () => {
  test("with nothing typed, it lists every screen and nothing else", () => {
    const results = searchAdmin("  ", data());
    expect(results.map((result) => result.href)).toEqual(SCREENS.map((screen) => screen.href));
    expect(results.map((result) => result.href)).toEqual(expect.arrayContaining([...NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href)), PHOTO_DETAILS_PATH]));
    expect(groups(results)).toEqual(["Screens"]);
  });

  test("before the admin data has arrived, it searches the screens only", () => {
    expect(groups(searchAdmin("paris", null))).toEqual([]);
    expect(searchAdmin("tags", null).map((result) => result.href)).toEqual(["/admin/tags"]);
  });

  test("ignores accents and capitals", () => {
    const results = searchAdmin("CAFE", data());
    expect(results.find((result) => result.group === "Media")?.label).toBe("Café Noir");
    expect(searchAdmin("zoe", data()).filter((result) => result.group === "People").map((result) => result.label)).toEqual(["Zoë Adams"]);
  });

  test("finds every kind, in a fixed order, each opening its own place", () => {
    const results = searchAdmin("paris", data());
    expect(groups(results)).toEqual(["Media", "Blog", "Galleries", "Tags", "Testimonials", "Inquiries", "Alerts"]);
    const href = (group: string) => results.find((result) => result.group === group)?.href;
    expect(href("Blog")).toBe("/admin/blog/edit?id=b1");
    expect(href("Galleries")).toBe("/admin/private-galleries?q=Paris%20lookbook");
    expect(href("Tags")).toBe("/admin/tags");
    expect(href("Testimonials")).toContain("review=r1");
    expect(href("Inquiries")).toContain("open=i1");
    expect(href("Alerts")).toContain("alert=a1");
  });

  test("a media item opens in the editor, people by name, services on their screen", () => {
    expect(searchAdmin("dune", data()).find((result) => result.group === "Media")?.href).toBe("/admin/media?edit=m2");
    expect(searchAdmin("zoe", data()).find((result) => result.group === "Media")?.label).toBe("Dune");
    expect(searchAdmin("zoe", data()).find((result) => result.group === "People")?.href).toBe("/admin/people?q=Zo%C3%AB%20Adams");
    expect(searchAdmin("editorial", data()).find((result) => result.group === "Services")?.href).toBe("/admin/services");
  });

  test("always offers to search the whole library, which this device holds only part of", () => {
    const row = searchAdmin("nothing like this", data()).find((result) => result.key === "media:search");
    expect(row?.label).toBe("Search all media for “nothing like this”");
    expect(row?.href).toBe("/admin/media/list?q=nothing%20like%20this");
  });

  test(`shows at most ${PER_GROUP} of a kind`, () => {
    const many = Array.from({ length: PER_GROUP + 4 }, (_, i) => media(`m${i}`, `Night ${i}`));
    const results = searchAdmin("night", data({ media: { items: many } }));
    expect(results.filter((result) => result.group === "Media" && result.key !== "media:search")).toHaveLength(PER_GROUP);
  });

  test("names a review's state, suspected spam included", () => {
    const spam = data({ testimonials: [{ id: "r2", name: "Bot", email: null, location: null, review: "x", isApproved: false, suspectedSpam: true }] });
    expect(searchAdmin("bot", spam).find((result) => result.group === "Testimonials")?.detail).toBe("Suspected spam");
  });
});
