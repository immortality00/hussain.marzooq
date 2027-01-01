import { beforeEach, describe, expect, test, vi } from "vitest";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));

import { PATCH } from "@/app/api/admin/photo-details/route";
import { NO_PHOTO_DETAILS } from "@/lib/photo-details";
import { readPhotoDetails } from "@/lib/server/photo-details";

type Db = Parameters<typeof readPhotoDetails>[0];
const stored = () => readPhotoDetails(memoryDb as unknown as Db);
async function save(body: unknown, version?: string) {
  const res = await PATCH(
    new Request("http://localhost/api/admin/photo-details", {
      method: "PATCH",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: version === undefined ? {} : { "x-hm-expected-version": version },
    })
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> & { details?: { updatedAt: string } } };
}

beforeEach(resetMemoryDb);

describe("saving the photo details", () => {
  test("keeps one record, and what each field said before", async () => {
    expect(await stored()).toEqual(NO_PHOTO_DETAILS);
    const first = await save({ name: "Hussain Marzooq", website: "hussain-marzooq.com" });
    expect(first.status).toBe(200);
    expect(first.body.details).toMatchObject({ website: "https://hussain-marzooq.com", earlier: {} });
    await save({ name: "Hussain Marzooq", website: "hussain.art" });
    expect(await stored()).toMatchObject({ website: "https://hussain.art", earlier: { website: ["https://hussain-marzooq.com"] } });
    expect(memory.collections.photo_details).toHaveLength(1);
  });

  test("asks first when another device saved since, and changes nothing", async () => {
    const { body } = await save({ name: "Hussain Marzooq", city: "Dubai" });
    const late = await save({ name: "Hussain Marzooq", city: "Paris" }, "");
    expect(late.status).toBe(409);
    expect(late.body).toMatchObject({ code: "RECORD_CHANGED", current: { city: "Dubai" } });
    expect((await stored()).city).toBe("Dubai");
    expect((await save({ name: "Hussain Marzooq", city: "Paris" }, body.details!.updatedAt)).status).toBe(200);
  });

  test("refuses what it can't use, saying why, and stores nothing", async () => {
    for (const body of ["not json", "[]", "null", JSON.stringify("text"), `{"name":"${"x".repeat(20_000)}"}`]) expect((await save(body)).body, body.slice(0, 20)).toEqual({ ok: false, error: "Invalid body." });
    expect(await save({ name: "Hussain", email: "nope" })).toEqual({ status: 400, body: { ok: false, error: "Email isn't a valid address." } });
    expect(await save({ name: { $ne: "" } })).toEqual({ status: 400, body: { ok: false, error: "Name is missing." } });
    expect(await stored()).toEqual(NO_PHOTO_DETAILS);
  });
});
