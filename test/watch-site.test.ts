import { beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId } from "mongodb";

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({
  revalidateTag: cache.revalidateTag,
  revalidatePath: cache.revalidatePath,
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));

import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { crossedBetween, refreshTimedPages } from "@/lib/server/watch/site";
import { TRANSITION_IMAGES_TAG } from "@/lib/transition-images";
import type { Db } from "mongodb";

const db = memoryDb as unknown as Db;
const NOW = new Date("2026-12-20T12:00:00Z");
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);
const lastRun = (at: Date) => ({ watch_state: [{ _id: "pages", checkedAt: at }] });

beforeEach(() => {
  cache.revalidateTag.mockClear();
  cache.revalidatePath.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("crossedBetween", () => {
  const since = minutes(-2).getTime();
  const now = NOW.getTime();

  it("is a time after the last run and not after now, as a Date or an ISO string", () => {
    expect(crossedBetween([minutes(-1)], since, now)).toBe(true);
    expect(crossedBetween([minutes(-1).toISOString()], since, now)).toBe(true);
    expect(crossedBetween([NOW], since, now)).toBe(true);
  });

  it("is never a time already counted, one still ahead, or no time at all", () => {
    expect(crossedBetween([minutes(-2)], since, now)).toBe(false);
    expect(crossedBetween([minutes(1)], since, now)).toBe(false);
    expect(crossedBetween([null, undefined, "", "soon", 5], since, now)).toBe(false);
  });
});

describe("refreshTimedPages", () => {
  it("refreshes every page when a scheduled item went live since the last run, and records the run", async () => {
    resetMemoryDb({ ...lastRun(minutes(-2)), media: [{ _id: new ObjectId(), publishAt: minutes(-1) }] });

    expect(await refreshTimedPages(db, NOW)).toEqual({ media: true, blog: false, nft: false });
    expect(cache.revalidateTag).toHaveBeenCalledWith(TRANSITION_IMAGES_TAG, { expire: 0 });
    expect(cache.revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(memory.collections.watch_state[0]).toMatchObject({ _id: "pages", checkedAt: NOW });
  });

  it("refreshes nothing for an item still scheduled, or one that went live before the last run", async () => {
    resetMemoryDb({
      ...lastRun(minutes(-2)),
      media: [
        { _id: new ObjectId(), publishAt: minutes(5) },
        { _id: new ObjectId(), publishAt: minutes(-10) },
      ],
    });

    expect(await refreshTimedPages(db, NOW)).toEqual({ media: false, blog: false, nft: false });
    expect(cache.revalidatePath).not.toHaveBeenCalled();
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });

  it("refreshes the blog when a scheduled post went live, not when a draft's date passed", async () => {
    resetMemoryDb({
      ...lastRun(minutes(-2)),
      blog_posts: [
        { _id: new ObjectId(), isPublished: true, publishedAt: minutes(-1) },
        { _id: new ObjectId(), isPublished: false, publishedAt: minutes(-1) },
      ],
    });
    expect(await refreshTimedPages(db, NOW)).toEqual({ media: false, blog: true, nft: false });
    expect(cache.revalidatePath).toHaveBeenCalledWith("/(site)/blog", "layout");

    cache.revalidatePath.mockClear();
    resetMemoryDb({ ...lastRun(minutes(-2)), blog_posts: [{ _id: new ObjectId(), isPublished: false, publishedAt: minutes(-1) }] });
    expect((await refreshTimedPages(db, NOW)).blog).toBe(false);
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it("refreshes the NFT pages when a sale started or ended, or an open edition closed", async () => {
    const minted = (facts: Record<string, unknown>) => ({ _id: new ObjectId(), nft: { chain: { facts } } });
    for (const doc of [
      minted({ sale: { start: minutes(-1).toISOString(), end: null } }),
      minted({ sale: { start: minutes(-60).toISOString(), end: minutes(-1).toISOString() } }),
      minted({ edition: { mintEnd: minutes(-1).toISOString() }, sale: null }),
      { _id: new ObjectId(), nft: { openUntil: minutes(-1).toISOString() } },
    ]) {
      cache.revalidatePath.mockClear();
      resetMemoryDb({ ...lastRun(minutes(-2)), media: [doc] });
      expect(await refreshTimedPages(db, NOW)).toEqual({ media: false, blog: false, nft: true });
      expect(cache.revalidatePath).toHaveBeenCalledWith("/(site)/nft", "layout");
    }
  });

  it("covers the whole time the watch was stopped", async () => {
    resetMemoryDb({ ...lastRun(minutes(-180)), media: [{ _id: new ObjectId(), publishAt: minutes(-90) }] });
    expect((await refreshTimedPages(db, NOW)).media).toBe(true);
  });

  it("looks back ten minutes on its first run", async () => {
    resetMemoryDb({ media: [{ _id: new ObjectId(), publishAt: minutes(-5) }] });
    expect((await refreshTimedPages(db, NOW)).media).toBe(true);

    resetMemoryDb({ media: [{ _id: new ObjectId(), publishAt: minutes(-30) }] });
    expect((await refreshTimedPages(db, NOW)).media).toBe(false);
  });
});
