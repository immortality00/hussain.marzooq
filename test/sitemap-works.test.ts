import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";
import { cityEntries, workEntries } from "@/lib/sitemap-works";

vi.mock("@/lib/server/db", async () => {
  const { memoryDb } = await import("@/test/support/memory-db");
  return { getDb: async () => memoryDb };
});
const cities = vi.hoisted(() => ({ list: [] as { href: string; works: { createdAt: string | null; updatedAt: string | null }[] }[] }));
vi.mock("@/lib/server/public-media", () => ({ getExhibitionCities: async () => cities.list }));

import { getSitemapWorks } from "@/lib/server/sitemap-works";

const ALL_ON = new Set(["photography", "videography", "nft"]);
const LISTED = { currency: "XTZ", editionType: "1/1", status: "available" };

function film(slug: string | undefined, extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(),
    title: slug ?? "Untitled",
    type: "embed",
    categories: ["videography"],
    embedUrl: "https://www.youtube-nocookie.com/embed/abcdefghijk",
    createdAt: new Date("2026-11-01"),
    updatedAt: new Date("2026-11-05"),
    isPublic: true,
    slug,
    ...extra,
  };
}

beforeEach(() => {
  resetMemoryDb({ media: [] });
  cities.list = [];
});

describe("the sitemap's work entries", () => {
  test("lists a named work at its address, dated by its newest date", () => {
    expect(
      workEntries("videography", [{ slug: "salsa-show", createdAt: new Date("2026-12-13"), updatedAt: new Date("2026-11-11") }])
    ).toEqual([{ path: "/videography/salsa-show", lastModified: new Date("2026-12-13") }]);
  });

  test("leaves out a work with no name, or a name an address can't hold", () => {
    expect(workEntries("videography", [{}, { slug: "" }, { slug: "Has Spaces" }, { slug: 42 }, { slug: "a<b" }])).toEqual([]);
  });

  test("lists an NFT only when the NFT page can list it", () => {
    expect(workEntries("nft", [{ slug: "sold", nft: LISTED }, { slug: "half", nft: { currency: "XTZ" } }])).toEqual([
      { path: "/nft/sold" },
    ]);
  });

  test("dates a city by its newest work, and drops a malformed address", () => {
    expect(
      cityEntries([
        { href: "/exhibition/paris", works: [{ createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z" }] },
        { href: "/exhibition/<x>", works: [] },
      ])
    ).toEqual([{ path: "/exhibition/paris", lastModified: new Date("2026-12-02T00:00:00.000Z") }]);
  });
});

describe("getSitemapWorks", () => {
  test("lists public films, listed NFTs and every exhibition city", async () => {
    memory.collections.media.push(
      film("salsa-show"),
      { ...film("muse"), type: "image", categories: ["photography", "nft"], nft: LISTED }
    );
    cities.list = [{ href: "/exhibition/paris", works: [] }];

    expect((await getSitemapWorks(ALL_ON)).map((work) => work.path)).toEqual([
      "/videography/salsa-show",
      "/nft/muse",
      "/exhibition/paris",
    ]);
  });

  test("never lists a hidden, scheduled, unnamed or retired work, or a photo", async () => {
    memory.collections.media.push(
      film("hidden", { isPublic: false }),
      film("later", { publishAt: new Date(Date.now() + 86_400_000) }),
      film(undefined),
      { ...film("retired"), type: "image", categories: ["nft"], nft: { ...LISTED, chain: { retired: true } } },
      { ...film("a-photo"), type: "image", categories: ["photography"] }
    );

    expect(await getSitemapWorks(ALL_ON)).toEqual([]);
  });

  test("lists no films or NFTs while their page is switched off", async () => {
    memory.collections.media.push(film("salsa-show"), {
      ...film("muse"),
      type: "image",
      categories: ["nft"],
      nft: LISTED,
    });

    expect(await getSitemapWorks(new Set(["photography"]))).toEqual([]);
  });
});
