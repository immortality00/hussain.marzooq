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
  revalidateMediaSurfaces: vi.fn(),
  revalidateHomePages: vi.fn(),
  revalidateSitePages: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/server/cloudinary-assets", () => ({
  isAllowedCloudinaryUrl: () => true,
  deleteManagedCloudinaryAsset: vi.fn(),
}));

import { POST } from "@/app/api/services/route";
import { PATCH } from "@/app/api/services/[id]/route";
import { DELETE as DELETE_TAG, PATCH as PATCH_TAG } from "@/app/api/media-tags/[id]/route";
import { revalidatePublicTree, revalidateSitePages } from "@/app/api/_lib/revalidate";

const CATEGORY = new ObjectId();
const FASHION = new ObjectId();
const PORTRAITS = new ObjectId();
const SERVICE = new ObjectId();
const LONG_AGO = new Date("2026-01-01T00:00:00Z");

const request = (body: unknown, method = "POST") =>
  new Request("http://localhost/api/services", {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
const params = (id: ObjectId) => ({ params: Promise.resolve({ id: String(id) }) });
const services = () => memory.collections.services as Record<string, unknown>[];
const serviceNamed = (name: string) => services().find((s) => s.name === name)!;

function service(name: string, workPage: string) {
  return {
    _id: name === "Fashion Photography" ? SERVICE : new ObjectId(),
    name,
    slug: name.toLowerCase().replaceAll(" ", "-"),
    category: "photography",
    categoryId: String(CATEGORY),
    description: "",
    imageUrl: "",
    workPage,
    isActive: true,
    isArchived: false,
    order: 0,
    updatedAt: LONG_AGO,
  };
}

beforeEach(() => {
  vi.mocked(revalidatePublicTree).mockClear();
  vi.mocked(revalidateSitePages).mockClear();
  resetMemoryDb({
    service_categories: [{ _id: CATEGORY, name: "Photography", slug: "photography", isActive: true, order: 0 }],
    media_tags: [
      { _id: FASHION, label: "Fashion", slug: "fashion", isActive: true, order: 0 },
      { _id: PORTRAITS, label: "Portraits", slug: "portraits", isActive: true, order: 1 },
    ],
    services: [
      service("Fashion Photography", "photography/fashion"),
      service("Fashion Videography", "videography/fashion"),
      service("Portrait photography", "photography/portraits"),
    ],
    media: [],
    nft_drafts: [],
    inquiries: [],
  });
});

describe("creating a service", () => {
  const base = { name: "Editorial", slug: "editorial", categoryId: String(CATEGORY) };

  test("stores the chosen tag page", async () => {
    const res = await POST(request({ ...base, workPage: "photography/portraits" }));
    expect(res.status).toBe(200);
    expect((await res.json()).item.workPage).toBe("photography/portraits");
    expect(serviceNamed("Editorial").workPage).toBe("photography/portraits");
  });

  test("with nothing chosen it opens the category's main page", async () => {
    const res = await POST(request(base));
    expect(res.status).toBe(200);
    expect(serviceNamed("Editorial").workPage).toBe("");
  });

  test("refuses a tag that doesn't exist, or anything that isn't a tag page, and saves nothing", async () => {
    for (const [workPage, error] of [
      ["photography/ghost", "“photography/ghost” isn't a tag page."],
      ["nft/fashion", "“nft/fashion” isn't a tag page."],
      ["/photography/fashion", "“/photography/fashion” isn't a tag page."],
      [{ $ne: "" }, "Choose the gallery page from the list."],
      [12, "Choose the gallery page from the list."],
    ] as const) {
      const res = await POST(request({ ...base, workPage }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(error);
    }
    expect(services()).toHaveLength(3);
  });

  test("a very long value is cut in the refusal", async () => {
    const res = await POST(request({ ...base, workPage: `photography/${"x".repeat(5000)}` }));
    expect(res.status).toBe(400);
    expect(((await res.json()).error as string).length).toBeLessThanOrEqual(120);
  });
});

describe("editing a service", () => {
  test("changes the destination, and an empty value goes back to the default", async () => {
    let res = await PATCH(request({ workPage: "photography/portraits" }, "PATCH"), params(SERVICE));
    expect(res.status).toBe(200);
    expect((await res.json()).item.workPage).toBe("photography/portraits");

    res = await PATCH(request({ workPage: "" }, "PATCH"), params(SERVICE));
    expect(res.status).toBe(200);
    expect(serviceNamed("Fashion Photography").workPage).toBe("");
  });

  test("a save without the field leaves it as it was", async () => {
    const res = await PATCH(request({ description: "New text" }, "PATCH"), params(SERVICE));
    expect(res.status).toBe(200);
    expect(serviceNamed("Fashion Photography").workPage).toBe("photography/fashion");
  });

  test("refuses a tag that doesn't exist and changes nothing", async () => {
    const res = await PATCH(request({ workPage: "videography/ghost", description: "New text" }, "PATCH"), params(SERVICE));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("“videography/ghost” isn't a tag page.");
    expect(serviceNamed("Fashion Photography")).toMatchObject({ workPage: "photography/fashion", description: "" });
  });
});

describe("services follow their tag", () => {
  test("renaming a tag moves every service that opens its page, in both disciplines", async () => {
    const res = await PATCH_TAG(request({ slug: "fashion-week" }, "PATCH"), params(FASHION));
    expect(res.status).toBe(200);

    expect(serviceNamed("Fashion Photography").workPage).toBe("photography/fashion-week");
    expect(serviceNamed("Fashion Videography").workPage).toBe("videography/fashion-week");
    expect(serviceNamed("Portrait photography")).toMatchObject({ workPage: "photography/portraits", updatedAt: LONG_AGO });
    expect(serviceNamed("Fashion Photography").updatedAt).not.toEqual(LONG_AGO);
    // Every page, the service pages included (tags show in every page's media popups).
    expect(revalidateSitePages).toHaveBeenCalled();
  });

  test("deleting a tag sends those services back to their category's main page", async () => {
    const res = await DELETE_TAG(new Request("http://localhost/api/media-tags/x", { method: "DELETE" }), params(FASHION));
    expect(res.status).toBe(200);

    expect(serviceNamed("Fashion Photography").workPage).toBe("");
    expect(serviceNamed("Fashion Videography").workPage).toBe("");
    expect(serviceNamed("Portrait photography").workPage).toBe("photography/portraits");
    expect(revalidateSitePages).toHaveBeenCalled();
  });

  test("a tag still used by media isn't deleted, and the services keep it", async () => {
    memory.collections.media = [{ _id: new ObjectId(), title: "Look", tags: ["fashion"] }];
    const res = await DELETE_TAG(new Request("http://localhost/api/media-tags/x", { method: "DELETE" }), params(FASHION));
    expect(res.status).toBe(409);
    expect(serviceNamed("Fashion Photography").workPage).toBe("photography/fashion");
  });
});

describe("a body that isn't a JSON object is refused, and nothing changes", () => {
  const broken = (method: string) =>
    new Request("http://localhost/api/x", { method, body: '{"workPage": ', headers: { "content-type": "application/json" } });

  test("editing a service", async () => {
    for (const req of [broken("PATCH"), request(["photography/fashion"], "PATCH"), request("text", "PATCH")]) {
      const res = await PATCH(req, params(SERVICE));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Invalid body");
    }
    expect(serviceNamed("Fashion Photography").updatedAt).toEqual(LONG_AGO);
  });

  test("editing a tag", async () => {
    const res = await PATCH_TAG(broken("PATCH"), params(FASHION));
    expect(res.status).toBe(400);
    expect((memory.collections.media_tags as Record<string, unknown>[])[0]).not.toHaveProperty("updatedAt");
  });
});
