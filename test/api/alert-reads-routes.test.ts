import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";

// Acting on the thing an alert is about reads the alert — answering an inquiry is seeing it — and a failed write to
// the alerts never fails the action itself.

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));

import { PATCH } from "@/app/api/inquiries/[id]/route";
import { inquiryAlertInput, keepAlert } from "@/lib/server/alerts/attention";

const db = memoryDb as unknown as Db;
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
const patch = (id: string, body: unknown) =>
  PATCH(
    new Request(`https://hussain.art/api/inquiries/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", "user-agent": MAC },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
type Doc = { key: string; readAt?: Date | null; steps: { kind: string; by: string | null }[] };
const alerts = () => (memory.collections.admin_alerts ?? []) as unknown as Doc[];

const first = new ObjectId();
const second = new ObjectId();

beforeEach(async () => {
  resetMemoryDb({
    inquiries: [
      { _id: first, name: "Sara", message: "A shoot.", status: "new" },
      { _id: second, name: "Ali", message: "A film.", status: "new" },
    ],
  });
  memory.unique.admin_alerts = ["openKey"];
  await keepAlert(db, inquiryAlertInput({ id: String(first), name: "Sara", message: "A shoot." }), new Date());
  await keepAlert(db, inquiryAlertInput({ id: String(second), name: "Ali", message: "A film." }), new Date());
});

describe("answering an inquiry", () => {
  test("reads its alert, on the device that answered, and no other", async () => {
    expect((await patch(String(first), { status: "replied" })).status).toBe(200);
    expect(alerts().map((alert) => Boolean(alert.readAt))).toEqual([true, false]);
    expect(alerts()[0]!.steps.at(-1)).toMatchObject({ kind: "viewed", by: "Mac · Safari" });
  });

  test("still answers when the alert can't be written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    memory.failWritesTo.add("admin_alerts");
    expect((await patch(String(first), { status: "replied" })).status).toBe(200);
    expect((memory.collections.inquiries as { status: string }[])[0]!.status).toBe("replied");
  });
});
