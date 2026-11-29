import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";

vi.mock("@/lib/server/db", async () => {
  const { memoryDb } = await import("@/test/support/memory-db");
  return { getDb: async () => memoryDb };
});
vi.mock("@/lib/server/page-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/page-settings")>()),
  getAllPageSettings: async () =>
    ["photography", "videography", "nft"].map((slug) => ({ slug, isActive: true, updatedAt: null })),
}));

import { getPublicNftWork, getPublicWork } from "@/lib/server/public-work";

const FILE = "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/photography/dune.jpg";
const LISTED = { price: 4, currency: "XTZ", editionType: "1/1", status: "available" };

function photo(extra: Record<string, unknown> = {}) {
  return {
    _id: new ObjectId(),
    title: "Dune",
    type: "image",
    categories: ["photography"],
    secureUrl: FILE,
    createdAt: new Date("2026-10-01"),
    slug: "dune",
    ...extra,
  };
}

beforeEach(() => resetMemoryDb({ media: [], people_profiles: [] }));

describe("a work's own page", () => {
  test("finds a public photo by its name, with its address", async () => {
    memory.collections.media.push(photo());
    const found = await getPublicWork("photography", "dune");

    expect(found).toMatchObject({ state: "found", item: { title: "Dune", href: "/photography/dune" } });
  });

  test("forwards a name from before a rename to the new address", async () => {
    memory.collections.media.push(photo({ slug: "dune-at-dawn", previousSlugs: ["dune"] }));

    expect(await getPublicWork("photography", "dune")).toEqual({ state: "moved", path: "/photography/dune-at-dawn" });
  });

  test("finds a work by its id while it has no name, and forwards the id once it has one", async () => {
    const unnamed = photo({ slug: undefined });
    const named = photo({ slug: "sea" });
    memory.collections.media.push(unnamed, named);

    expect(await getPublicWork("photography", String(unnamed._id))).toMatchObject({
      state: "found",
      item: { href: `/photography/${String(unnamed._id)}` },
    });
    expect(await getPublicWork("photography", String(named._id))).toEqual({ state: "moved", path: "/photography/sea" });
  });

  test("finds nothing its listing doesn't show", async () => {
    memory.collections.media.push(
      photo({ slug: "hidden", isPublic: false }),
      photo({ slug: "later", publishAt: new Date(Date.now() + 86_400_000) }),
      photo({ slug: "film", type: "embed", categories: ["videography"] }),
      photo({ slug: "reel", categories: ["showreel"] })
    );

    for (const name of ["hidden", "later", "film", "reel", "missing", "Not-A-Name", "a".repeat(101)]) {
      expect(await getPublicWork("photography", name)).toBeNull();
    }
    expect(await getPublicWork("videography", "film")).toMatchObject({ state: "found", item: { href: "/videography/film" } });
  });

  test("an NFT is found on the NFT page while it is listed, never once retired", async () => {
    memory.collections.media.push(
      photo({ slug: "blue-hour", categories: ["nft"], nft: LISTED }),
      photo({ slug: "gone", categories: ["nft"], nft: { ...LISTED, chain: { retired: true } } })
    );

    expect(await getPublicNftWork("blue-hour")).toMatchObject({ state: "found", item: { href: "/nft/blue-hour" } });
    expect(await getPublicNftWork("gone")).toBeNull();
  });
});
