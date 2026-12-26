import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { ensureAttentionAlerts } from "@/lib/server/alerts/attention";
import { inquiriesInView, SPAM_FILTER } from "@/app/admin/(protected)/inquiries/lib/utils";
import { matches } from "@/app/admin/(protected)/testimonials/lib/useTestimonialActions";
import type { TestimonialItem } from "@/app/admin/(protected)/testimonials/components/TestimonialShared";

// Suspected spam (LEAD1) has its own view in Inquiries and Testimonials, and is left out of every other view and of
// the alerts.

describe("Inquiries' views", () => {
  const items = [
    { id: "a", status: "new", suspectedSpam: false },
    { id: "b", status: "replied", suspectedSpam: false },
    { id: "c", status: "new", suspectedSpam: true },
  ];
  const ids = (filter: string) => inquiriesInView(items, filter).map((it) => it.id);

  test("every view but Suspected spam leaves spam out", () => {
    expect(ids("")).toEqual(["a", "b"]);
    expect(ids("new")).toEqual(["a"]);
    expect(ids(SPAM_FILTER)).toEqual(["c"]);
  });
});

describe("Testimonials' views", () => {
  const review = (id: string, isApproved: boolean, suspectedSpam: boolean) =>
    ({ id, name: id, review: "Lovely", isApproved, suspectedSpam }) as TestimonialItem;
  const items = [review("pending", false, false), review("approved", true, false), review("spam", false, true)];
  const ids = (status: "all" | "pending" | "approved" | "spam") =>
    items.filter((item) => matches(item, status, "")).map((item) => item.id);

  test("All, Pending and Approved leave spam out; Suspected spam shows only it", () => {
    expect(ids("all")).toEqual(["pending", "approved"]);
    expect(ids("pending")).toEqual(["pending"]);
    expect(ids("approved")).toEqual(["approved"]);
    expect(ids("spam")).toEqual(["spam"]);
  });
});

describe("the alerts' check", () => {
  beforeEach(() => {
    resetMemoryDb({
      inquiries: [
        { _id: new ObjectId(), name: "Real", message: "Hi", status: "new" },
        { _id: new ObjectId(), name: "Trapped", message: "Hi", status: "new", suspectedSpam: true },
      ],
      testimonials: [
        { _id: new ObjectId(), name: "Real", review: "Good", isApproved: false },
        { _id: new ObjectId(), name: "Trapped", review: "Good", isApproved: false, suspectedSpam: true },
      ],
    });
    memory.unique.admin_alerts = ["openKey"];
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  test("keeps no alert for suspected spam", async () => {
    await ensureAttentionAlerts(memoryDb as unknown as Db, new Date());
    const titles = (memory.collections.admin_alerts ?? []).map((doc) => (doc as { title: string }).title);
    expect(titles).toEqual(expect.arrayContaining(["New inquiry from Real", "New review from Real"]));
    expect(titles.some((title) => title.includes("Trapped"))).toBe(false);
  });
});
