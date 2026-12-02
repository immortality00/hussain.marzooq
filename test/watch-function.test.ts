import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// netlify/functions/watch.mts: every 2 minutes it asks the site to run the watch, with the key, and only logs when the
// site doesn't take it — it never throws (a scheduled function that throws is only retried by the next schedule).

const calls: { url: string; init: RequestInit }[] = [];
let answer: () => Promise<Response>;

beforeEach(() => {
  calls.length = 0;
  answer = async () => new Response(JSON.stringify({ ok: true }), { status: 202 });
  vi.stubEnv("ADMIN_COOKIE_SECRET", "function-secret");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer();
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the scheduled watch function", () => {
  test("runs every 2 minutes and POSTs the site's /api/watch with the key", async () => {
    const { default: watch, config } = await import("@/netlify/functions/watch.mjs");
    const { watchKey } = await import("@/lib/server/watch-key");
    expect(config).toEqual({ schedule: "*/2 * * * *" });
    await watch();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/\/api\/watch$/);
    expect(calls[0]!.init.method).toBe("POST");
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${watchKey()}`);
    expect(console.error).not.toHaveBeenCalled();
  });

  test("without a cookie secret it still sends the request (it keeps the server warm), with no key", async () => {
    vi.stubEnv("ADMIN_COOKIE_SECRET", "");
    const { default: watch } = await import("@/netlify/functions/watch.mjs");
    answer = async () => new Response("{}", { status: 401 });
    await watch();
    expect(calls[0]!.init.headers).not.toHaveProperty("authorization");
    expect(console.error).toHaveBeenCalledWith("[watch] the site answered 401");
  });

  test("a site that doesn't answer is logged, never thrown", async () => {
    const { default: watch } = await import("@/netlify/functions/watch.mjs");
    answer = async () => {
      throw new TypeError("fetch failed");
    };
    await expect(watch()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith("[watch] the site did not answer:", "fetch failed");
  });
});
