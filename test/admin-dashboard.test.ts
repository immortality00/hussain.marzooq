import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];

const facetRows: Record<string, unknown> = {
  media: { total: [{ n: 12 }], public: [{ n: 9 }], byCategory: [{ _id: "photography", count: 7 }, { _id: "nft", count: 2 }] },
  inquiries: { active: [{ n: 4 }] },
};

const counts: Record<string, number> = { services: 4, private_galleries: 1, testimonials: 5, people_profiles: 6 };

vi.mock("@/lib/server/db", () => ({
  getDb: async () => ({
    collection: (name: string) => ({
      aggregate: () => {
        calls.push(`aggregate:${name}`);
        return { toArray: async () => [facetRows[name]] };
      },
      countDocuments: async () => {
        calls.push(`count:${name}`);
        return counts[name];
      },
    }),
  }),
}));

import { getAdminDashboardStats } from "@/lib/server/admin-dashboard";

beforeEach(() => {
  calls.length = 0;
});

// The library's sizes, one read per collection. What waits for him is counted by its alerts (test/alerts.test.ts), not
// here.
describe("admin dashboard counts", () => {
  it("reads each collection once and maps every figure the dashboard shows", async () => {
    const stats = await getAdminDashboardStats();
    expect(stats).toEqual({
      media: expect.objectContaining({ total: 12, public: 9 }),
      testimonials: { total: 5 },
      inquiries: { active: 4 },
      people: 6,
      services: 4,
      privateGalleries: 1,
    });
    expect(stats.media.byCategory.find((c) => c.key === "photography")?.count).toBe(7);
    expect(stats.media.byCategory.find((c) => c.key === "showreel")?.count).toBe(0);
    expect(calls.sort()).toEqual(
      [
        "aggregate:inquiries",
        "aggregate:media",
        "count:people_profiles",
        "count:testimonials",
        "count:private_galleries",
        "count:services",
      ].sort()
    );
  });
});
