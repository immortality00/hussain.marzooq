import { beforeEach, describe, expect, test, vi } from "vitest";
import { resetMemoryDb } from "@/test/support/memory-db";

const { down } = vi.hoisted(() => ({ down: { on: false } }));
vi.mock("@/lib/server/db", async () => ({
  getDb: async () => {
    if (down.on) throw new Error("no database");
    return (await import("@/test/support/memory-db")).memoryDb;
  },
}));
vi.mock("@/lib/server/page-settings", () => ({ getAllPageSettings: async () => [] }));
vi.mock("@/lib/server/page-seo", () => ({ getPageSeo: async () => ({}) }));
vi.mock("@/lib/server/page-sections", () => ({ getPageSections: async () => ({}) }));
vi.mock("@/lib/server/public-media", () => ({ getMediaByTag: async () => [] }));

import { getTagNames } from "@/lib/server/public-media-tags";
import { getTagLinks } from "@/lib/server/tag-pages";

beforeEach(() => {
  down.on = false;
  resetMemoryDb({
    media_tags: [
      { slug: "fine-art", label: "Fine Art", isActive: true },
      { slug: "interactive-nft", label: "Interactive NFT", isActive: true },
      { slug: "old", label: "Old", isActive: false },
      { slug: "nameless", isActive: true },
    ],
  });
});

describe("a tag's name, as Hussain wrote it", () => {
  test("every active tag's, by its web-address form", async () => {
    expect(await getTagNames()).toEqual({ "fine-art": "Fine Art", "interactive-nft": "Interactive NFT" });
  });

  test("comes with the tag pages, so a work whose tag has no page still shows it", async () => {
    expect((await getTagLinks()).names).toEqual({ "fine-art": "Fine Art", "interactive-nft": "Interactive NFT" });
  });

  test("a failed read throws, so a mint never goes out without its tags", async () => {
    down.on = true;
    await expect(getTagNames()).rejects.toThrow("no database");
  });
});
