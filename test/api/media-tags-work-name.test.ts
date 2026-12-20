import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null, isAdminAuthedServer: async () => true }));
vi.mock("@/lib/server/db", async () => {
  const { memoryDb } = await import("@/test/support/memory-db");
  return { getDb: async () => memoryDb };
});
vi.mock("@/app/api/_lib/revalidate", () => ({
  revalidatePublicTree: vi.fn(),
  revalidatePublicPattern: vi.fn(),
  revalidateMediaSurfaces: vi.fn(),
  revalidateSitePages: vi.fn(),
  revalidateHomePages: vi.fn(),
}));

import { POST } from "@/app/api/media-tags/route";
import { PATCH } from "@/app/api/media-tags/[id]/route";

const TAG_ID = new ObjectId();

const json = (body: unknown, method = "POST") =>
  new Request("http://localhost/api/media-tags", { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

beforeEach(() => {
  resetMemoryDb({
    media: [{ _id: new ObjectId(), title: "Dune", slug: "dune", previousSlugs: ["desert"], tags: [] }],
    media_tags: [{ _id: TAG_ID, label: "Fashion", slug: "fashion", isActive: true, order: 0 }],
    nft_drafts: [],
  });
});

describe("a tag can't take a work's address (DL1)", () => {
  test("a new tag named like a work, or a work before its rename, is refused", async () => {
    for (const slug of ["dune", "desert"]) {
      const res = await POST(json({ label: slug }));
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe(`“${slug}” is already the address of a work: “Dune”.`);
    }
    expect(memory.collections.media_tags).toHaveLength(1);
  });

  test("renaming a tag to a work's name is refused, and the tag keeps its name", async () => {
    const res = await PATCH(json({ slug: "dune" }, "PATCH"), { params: Promise.resolve({ id: String(TAG_ID) }) });

    expect(res.status).toBe(409);
    expect(memory.collections.media_tags[0].slug).toBe("fashion");
  });

  test("any other name is fine", async () => {
    const res = await POST(json({ label: "Portraits" }));
    expect(res.status).toBeLessThan(300);
  });
});
