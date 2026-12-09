import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";

// LEAD1: an inquiry carries where it came from; a filled spam trap is saved as suspected spam with no alert (an AI
// agent filling the form for someone must not lose the lead), after every check that refused it before.

const guards = vi.hoisted(() => ({ limited: false }));
const alerts = vi.hoisted(() => ({ queueAdminAlert: vi.fn() }));

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async () => ({ limited: guards.limited }),
  claimDuplicateWindow: async () => ({ duplicated: false }),
  releaseDuplicateWindow: async () => {},
}));
vi.mock("@/lib/server/admin-alerts", () => alerts);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.stubEnv("ADMIN_COOKIE_SECRET", "form-token-test-secret");

import { POST as postInquiry } from "@/app/api/inquiries/route";
import { PATCH as patchInquiry } from "@/app/api/inquiries/[id]/route";
import { POST as postReview } from "@/app/api/testimonials/submit/route";
import { PATCH as patchReview } from "@/app/api/testimonials/[id]/route";
import { issueFormToken } from "@/lib/server/form-token";

type Row = Record<string, unknown> & { _id: ObjectId };
const rows = (name: string) => (memory.collections[name] ?? []) as Row[];
const alertRows = () => rows("admin_alerts") as (Row & { key: string; readAt?: Date | null })[];

const SERVICE = new ObjectId();

const json = (url: string, method: string, body: unknown) =>
  new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const sendInquiry = (overrides: Record<string, unknown> = {}) =>
  postInquiry(
    json("http://localhost/api/inquiries", "POST", {
      name: "Visitor",
      email: "visitor@example.com",
      message: `A portrait session ${Math.random()}`,
      serviceId: String(SERVICE),
      formToken: issueFormToken("inquiry", Date.now() - 60_000),
      ...overrides,
    })
  );

const sendReview = (overrides: Record<string, unknown> = {}) =>
  postReview(
    json("http://localhost/api/testimonials/submit", "POST", {
      name: "Visitor",
      email: "visitor@example.com",
      review: "Lovely work.",
      rating: 5,
      consent: true,
      formToken: issueFormToken("review", Date.now() - 60_000),
      ...overrides,
    })
  );

const patch = (route: typeof patchInquiry, kind: string, id: ObjectId, body: unknown) =>
  route(json(`http://localhost/api/${kind}/${id}`, "PATCH", body), { params: Promise.resolve({ id: String(id) }) });

beforeEach(() => {
  resetMemoryDb({
    inquiries: [],
    testimonials: [],
    services: [{ _id: SERVICE, name: "Portraits", category: "photography", isActive: true, inquiriesCount: 0 }],
  });
  memory.unique.admin_alerts = ["openKey"];
  guards.limited = false;
  vi.clearAllMocks();
});

const serviceCount = () => rows("services")[0]!.inquiriesCount;

describe("an inquiry's source", () => {
  test("is stored checked, and carried by its alert", async () => {
    const res = await sendInquiry({
      source: { referrerHost: "chatgpt.com", landingPath: "/contact", utmSource: "chatgpt.com", foundVia: "ai" },
    });
    expect(res.status).toBe(200);
    expect(rows("inquiries")[0]!.source).toEqual({
      referrerHost: "chatgpt.com",
      landingPath: "/contact",
      utmSource: "chatgpt.com",
      utmMedium: null,
      utmCampaign: null,
      foundVia: "ai",
    });
    expect(alerts.queueAdminAlert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "inquiry", source: expect.objectContaining({ referrerHost: "chatgpt.com" }) })
    );
    expect(alertRows()[0]!.lines).toContain("From chatgpt.com · Said: ChatGPT or another AI assistant");
  });

  test.each([
    ["a hostile value", { referrerHost: "<img src=x>", foundVia: "tiktok", utmSource: ["a"] }],
    ["not an object", "chatgpt.com"],
    ["an array", [1, 2]],
  ])("never refuses the inquiry over %s, and stores nothing of it", async (_, source) => {
    expect((await sendInquiry({ source })).status).toBe(200);
    expect(rows("inquiries")[0]).not.toHaveProperty("source");
  });
});

describe("a filled spam trap", () => {
  test("saves the inquiry as suspected spam, with no alert and no service count", async () => {
    const res = await sendInquiry({ hm_extra: "https://spam.example" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, id: expect.any(String) });
    expect(rows("inquiries")[0]).toMatchObject({ suspectedSpam: true, status: "new" });
    expect(alerts.queueAdminAlert).not.toHaveBeenCalled();
    expect(alertRows()).toHaveLength(0);
    expect(serviceCount()).toBe(0);
  });

  test("the old field name is still a trap", async () => {
    await sendInquiry({ website: "spam.example" });
    expect(rows("inquiries")[0]).toMatchObject({ suspectedSpam: true });
  });

  test("still meets every check first: a bad token or the rate limit refuses it, nothing is saved", async () => {
    expect((await sendInquiry({ hm_extra: "x", formToken: "v1.inquiry.1.deadbeef" })).status).toBe(400);
    guards.limited = true;
    expect((await sendInquiry({ hm_extra: "x" })).status).toBe(429);
    expect((await sendReview({ hm_extra: "x" })).status).toBe(429);
    expect(rows("inquiries")).toHaveLength(0);
    expect(rows("testimonials")).toHaveLength(0);
  });

  test("saves a review as suspected spam with no alert", async () => {
    expect((await sendReview({ hm_extra: "x" })).status).toBe(200);
    expect(rows("testimonials")[0]).toMatchObject({ suspectedSpam: true, isApproved: false });
    expect(alerts.queueAdminAlert).not.toHaveBeenCalled();
    expect(alertRows()).toHaveLength(0);
  });

  test("an empty trap is an ordinary review with its alert", async () => {
    expect((await sendReview({ hm_extra: "" })).status).toBe(200);
    expect(rows("testimonials")[0]).not.toHaveProperty("suspectedSpam");
    expect(alerts.queueAdminAlert).toHaveBeenCalledTimes(1);
  });
});

describe("Not spam", () => {
  test("moves an inquiry to New, counts it for its service and keeps its alert already read", async () => {
    await sendInquiry({ hm_extra: "x", source: { referrerHost: "perplexity.ai" } });
    const id = rows("inquiries")[0]!._id;
    await patch(patchInquiry, "inquiries", id, { status: "replied", isArchived: true });
    await patch(patchInquiry, "inquiries", id, { isArchived: false });
    expect(serviceCount()).toBe(0);

    expect((await patch(patchInquiry, "inquiries", id, { suspectedSpam: false })).status).toBe(200);
    expect(rows("inquiries")[0]).toMatchObject({ suspectedSpam: false, status: "new" });
    expect(serviceCount()).toBe(1);
    expect(alertRows()).toHaveLength(1);
    expect(alertRows()[0]).toMatchObject({ key: `inquiry:${id}`, readAt: expect.any(Date) });
    expect(alertRows()[0]!.lines).toContain("From perplexity.ai");
  });

  test("a PATCH never marks an inquiry as spam, and a real one is left alone", async () => {
    await sendInquiry();
    const id = rows("inquiries")[0]!._id;
    await patch(patchInquiry, "inquiries", id, { suspectedSpam: true });
    await patch(patchInquiry, "inquiries", id, { suspectedSpam: false });
    expect(rows("inquiries")[0]).not.toHaveProperty("suspectedSpam");
    expect(serviceCount()).toBe(1);
  });

  test("moves a review to Pending with its alert read; approving clears the mark too", async () => {
    await sendReview({ hm_extra: "x" });
    await sendReview({ hm_extra: "x", name: "Second" });
    const [first, second] = rows("testimonials");

    expect((await patch(patchReview, "testimonials", first!._id, { suspectedSpam: false })).status).toBe(200);
    expect(rows("testimonials")[0]).toMatchObject({ suspectedSpam: false, isApproved: false });
    expect(alertRows()).toEqual([expect.objectContaining({ key: `review:${first!._id}`, readAt: expect.any(Date) })]);

    expect((await patch(patchReview, "testimonials", second!._id, { isApproved: true })).status).toBe(200);
    expect(rows("testimonials")[1]).toMatchObject({ suspectedSpam: false, isApproved: true });
    expect(alertRows()).toHaveLength(1);
  });

  test("a review PATCH with nothing it can change is still refused", async () => {
    await sendReview();
    const res = await patch(patchReview, "testimonials", rows("testimonials")[0]!._id, { suspectedSpam: true });
    expect(res.status).toBe(400);
  });
});
