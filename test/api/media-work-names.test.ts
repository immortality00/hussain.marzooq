import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => {
  const { memoryDb } = await import("@/test/support/memory-db");
  return { getDb: async () => memoryDb };
});
vi.mock("@/app/api/_lib/revalidate", () => ({
  revalidateMediaSurfaces: vi.fn(),
  revalidateSitePages: vi.fn(),
  revalidatePublicTree: vi.fn(),
}));
vi.mock("@/lib/server/video-posters", () => ({
  storeVideoPoster: vi.fn(async () => null),
  deleteVideoPoster: vi.fn(),
  discardUnsavedPoster: vi.fn(),
}));
vi.mock("@/lib/server/cloudinary-private", async () => ({
  ...(await vi.importActual<object>("@/lib/server/cloudinary-private")),
  convertAssetDeliveryType: vi.fn(async (params: { publicId: string; to: string }) => ({
    ok: true as const,
    secureUrl: `https://res.cloudinary.com/demo/image/${params.to}/v2/${params.publicId}.jpg`,
  })),
}));
vi.mock("@/app/admin/(protected)/blog/lib/server", async () => ({
  ...(await vi.importActual<object>("@/app/admin/(protected)/blog/lib/server")),
  savedBlogPost: async () => ({ item: {}, form: {} }),
}));

import { POST as create } from "@/app/api/media/create/route";
import { PATCH } from "@/app/api/media/[id]/route";

const CLOUD = "https://res.cloudinary.com/demo/image/upload/v1";
const fileOf = (name: string) => ({
  secureUrl: `${CLOUD}/hm_visuals/media/photography/${name}.jpg`,
  publicId: `hm_visuals/media/photography/${name}`,
  resourceType: "image",
});
const photo = { type: "image", categories: ["photography"], tags: [], peopleIds: [], appearances: [] };
const post = (url: string, body: unknown, method = "POST") => new Request(url, { method, body: JSON.stringify(body) });
const docOf = (id: unknown) => memory.collections.media.find((doc) => String(doc._id) === String(id))!;

beforeEach(() => {
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo");
  resetMemoryDb({ media: [], blog_posts: [], people_profiles: [], media_tags: [], private_galleries: [], nft_drafts: [] });
  memory.unique = { media: ["slug"] };
});

describe("a work's name in its address (DL1)", () => {
  test("a new work is named by its title; another with the same title takes the next number", async () => {
    const first = await (await create(post("http://localhost/api/media/create", { ...photo, ...fileOf("a"), title: "Gold Hour" }))).json();
    const second = await (await create(post("http://localhost/api/media/create", { ...photo, ...fileOf("b"), title: "Gold hour" }))).json();

    expect(docOf(first.id).slug).toBe("gold-hour");
    expect(docOf(second.id).slug).toBe("gold-hour-2");
  });

  test("a new title moves the address and keeps the old one, which forwards", async () => {
    const doc = { _id: new ObjectId(), ...photo, ...fileOf("a"), title: "Gold Hour", slug: "gold-hour", isPublic: true };
    memory.collections.media.push(doc);

    const res = await PATCH(post("http://localhost/api/media/x", { ...photo, ...fileOf("a"), title: "Blue Hour" }, "PATCH"), {
      params: Promise.resolve({ id: String(doc._id) }),
    });

    expect(res.status).toBe(200);
    expect(docOf(doc._id)).toMatchObject({ slug: "blue-hour", previousSlugs: ["gold-hour"] });
  });

  test("an edit that keeps the title keeps the address", async () => {
    const doc = { _id: new ObjectId(), ...photo, ...fileOf("a"), title: "Gold Hour", slug: "gold-hour", isPublic: true };
    memory.collections.media.push(doc);

    await PATCH(post("http://localhost/api/media/x", { ...photo, ...fileOf("a"), title: "Gold Hour", year: 2025 }, "PATCH"), {
      params: Promise.resolve({ id: String(doc._id) }),
    });

    expect(docOf(doc._id).slug).toBe("gold-hour");
    expect(docOf(doc._id).previousSlugs).toBeUndefined();
  });
});
