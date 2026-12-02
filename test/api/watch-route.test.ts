import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// POST /api/watch: the scheduled watch's door. Without the key it answers 401 before the database is touched; with it,
// one run starts after the answer, at most 10 in 10 minutes.

const { after, runWatch, getDb, limit } = vi.hoisted(() => ({
  after: vi.fn(),
  runWatch: vi.fn(async () => {}),
  getDb: vi.fn(async () => {
    throw new Error("the database must not be touched");
  }),
  limit: vi.fn(async () => ({ limited: false, count: 1, resetAt: "" })),
}));

vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after }));
vi.mock("@/lib/server/watch/run", () => ({ runWatch }));
vi.mock("@/lib/server/db", () => ({ getDb }));
vi.mock("@/lib/server/request-guards", () => ({ consumeFixedWindowRateLimit: limit }));

import * as route from "@/app/api/watch/route";
import { watchKey } from "@/lib/server/watch-key";

const post = (authorization?: string) =>
  route.POST(new Request("https://hussain.art/api/watch", { method: "POST", headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ADMIN_COOKIE_SECRET", "watch-route-secret");
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/watch", () => {
  test.each([
    ["no key", undefined],
    ["a wrong key", `Bearer ${"0".repeat(64)}`],
    ["the key without Bearer", "KEY"],
  ])("%s: 401, and nothing is read or counted", async (_name, header) => {
    const res = await post(header === "KEY" ? watchKey()! : header);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(limit).not.toHaveBeenCalled();
    expect(getDb).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  test("the key: 202, and the run starts after the answer", async () => {
    const res = await post(`Bearer ${watchKey()}`);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true });
    expect(limit).toHaveBeenCalledWith(expect.objectContaining({ bucket: "watch", key: "all", limit: 10, windowMs: 600_000 }));
    expect(runWatch).not.toHaveBeenCalled();
    await after.mock.calls[0]![0]();
    expect(runWatch).toHaveBeenCalledTimes(1);
  });

  test("past 10 runs in 10 minutes: 429 and no run", async () => {
    limit.mockResolvedValueOnce({ limited: true, count: 11, resetAt: "" });
    const res = await post(`Bearer ${watchKey()}`);
    expect(res.status).toBe(429);
    expect(after).not.toHaveBeenCalled();
  });

  test("with no cookie secret, even an empty-looking key is refused", async () => {
    vi.stubEnv("ADMIN_COOKIE_SECRET", "");
    expect((await post(`Bearer ${"a".repeat(64)}`)).status).toBe(401);
  });

  test("only POST is answered (Next answers 405 for the rest)", () => {
    expect(Object.keys(route).filter((name) => /^[A-Z]+$/.test(name))).toEqual(["POST"]);
  });
});
