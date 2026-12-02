import { createHmac } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { hasWatchKey, watchKey } from "@/lib/server/watch-key";

// The scheduled watch's key (netlify/functions/watch.mts sends it, /api/watch checks it): derived from the cookie
// secret, never the secret itself, and only the exact bearer token passes.

afterEach(() => vi.unstubAllEnvs());

describe("the watch key", () => {
  test("is an HMAC of a fixed label with the cookie secret, and follows the secret", () => {
    vi.stubEnv("ADMIN_COOKIE_SECRET", "first-secret");
    const first = watchKey();
    expect(first).toBe(createHmac("sha256", "first-secret").update("hussain-art:watch:v1").digest("hex"));
    expect(first).not.toContain("first-secret");
    vi.stubEnv("ADMIN_COOKIE_SECRET", "second-secret");
    expect(watchKey()).not.toBe(first);
  });

  test("doesn't exist without a cookie secret, and then nothing passes", () => {
    vi.stubEnv("ADMIN_COOKIE_SECRET", "  ");
    expect(watchKey()).toBeNull();
    expect(hasWatchKey(`Bearer ${"a".repeat(64)}`)).toBe(false);
  });

  test("passes only as the exact bearer token", () => {
    vi.stubEnv("ADMIN_COOKIE_SECRET", "a-secret");
    const key = watchKey()!;
    const changed = `${key.slice(0, -1)}${key.endsWith("0") ? "1" : "0"}`;

    expect(hasWatchKey(`Bearer ${key}`)).toBe(true);
    expect(hasWatchKey(` Bearer ${key} `)).toBe(true);
    for (const header of [null, "", key, `Basic ${key}`, `Bearer ${changed}`, `Bearer ${key.toUpperCase()}`, `Bearer ${key}0`, `Bearer ${key.slice(1)}`]) {
      expect(hasWatchKey(header)).toBe(false);
    }
  });

  test("a key made with another secret doesn't pass", () => {
    vi.stubEnv("ADMIN_COOKIE_SECRET", "old-secret");
    const old = watchKey()!;
    vi.stubEnv("ADMIN_COOKIE_SECRET", "new-secret");
    expect(hasWatchKey(`Bearer ${old}`)).toBe(false);
  });
});
