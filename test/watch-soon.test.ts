import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { TzktEvent } from "@/lib/server/tzkt";

// The contract check right after an operation confirmed on the site: it waits for the block to be final, never overlaps
// the scheduled run nor alerts what that one did, and runs only where the scheduled watch does.

const { chain, sent, guards } = vi.hoisted(() => ({
  chain: { events: [] as TzktEvent[], head: 1000, moves: true, down: false, headReads: 0, slowMs: 0 },
  sent: [] as string[],
  guards: { claimed: new Set<string>(), limited: false, counted: [] as unknown[] },
}));

vi.mock("@/lib/server/db", () => ({ getDb: async () => memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  claimDuplicateWindow: async ({ bucket, key }: { bucket: string; key: string }) => {
    const duplicated = guards.claimed.has(`${bucket}:${key}`);
    guards.claimed.add(`${bucket}:${key}`);
    return { duplicated, expiresAt: "" };
  },
  consumeFixedWindowRateLimit: async (params: unknown) => {
    guards.counted.push(params);
    return { limited: guards.limited, count: 1, resetAt: "" };
  },
}));
vi.mock("@/lib/server/tzkt", () => {
  const up = () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
  };
  return {
    tzktHeadLevel: async () => {
      up();
      chain.headReads += 1;
      if (chain.slowMs) await new Promise((resolve) => setTimeout(resolve, chain.slowMs));
      return chain.head;
    },
    tzktNewestEventId: async () => 0,
    tzktContractEvents: async (_contracts: string[], afterId: number) => {
      up();
      return { events: chain.events.filter((event) => event.id > afterId), head: chain.head };
    },
    tzktTransactionOrigins: async (ids: number[]) => new Map(ids.map((id) => [id, { hash: `op${id}`, signer: null }])),
    tzktTokenFacts: async () => new Map([["4", { name: "Muse", symbol: null, decimals: 0 }]]),
    tzktBigMapEntries: async () => [],
    tzktContractFacts: async () => null,
    tzktStorage: async () => ({}),
  };
});
// objkt's offers and sales have their own test (watch-market.test.ts).
vi.mock("@/lib/server/watch/market", () => ({ checkMarket: async () => {} }));
vi.mock("@/lib/server/watch/deliver", () => ({
  deliverWatchAlert: async (message: { title: string }) => {
    sent.push(message.title);
    return { reached: true, failed: false };
  },
  undelivered: () => false,
}));
vi.mock("@/lib/server/watch/checks", () => ({ runPeriodicChecks: async () => {} }));
vi.mock("@/lib/server/watch/site", () => ({ runSiteUpkeep: async () => {} }));

import { runWatch } from "@/lib/server/watch/run";
import { checkContractsSoon, scheduleContractCheck } from "@/lib/server/watch/soon";
import { claimLease, contractsStateId, releaseLease } from "@/lib/server/watch/state";

const db = memoryDb as unknown as Db;
const HASH = `oo${"A".repeat(49)}`;
const T0 = new Date("2026-12-24T12:21:00Z");
const BLOCK_MS = 6_000;

const cursor = () => (memory.collections.watch_state?.find((doc) => doc._id === contractsStateId()) as { cursor?: number } | undefined)?.cursor;

/** The scheduled watch last checked `minutesAgo`. */
function watchedHere(minutesAgo: number) {
  memory.collections.watch_state = [
    { _id: contractsStateId(), cursor: 100, checkedAt: new Date(T0.getTime() - minutesAgo * 60_000), failingSince: null, failingAlerted: false, retry: null },
  ];
}

const accepted = (id: number, level: number): TzktEvent => ({
  id,
  level,
  timestamp: "2026-12-24T12:21:00Z",
  contract: TEZOS_CONTRACTS.offers,
  tag: "offer_accepted",
  payload: { maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amount: "3000000", seller: TEZOS_CONTRACTS.collection, royalty: "0", offer_id: String(id), token_id: "4" },
  transactionId: id * 10,
});

let blocks: ReturnType<typeof setInterval>;

beforeEach(() => {
  resetMemoryDb();
  Object.assign(chain, { events: [], head: 1000, moves: true, down: false, headReads: 0, slowMs: 0 });
  Object.assign(guards, { claimed: new Set(), limited: false, counted: [] });
  sent.length = 0;
  vi.useFakeTimers({ now: T0 });
  blocks = setInterval(() => {
    if (chain.moves) chain.head += 1;
  }, BLOCK_MS);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  clearInterval(blocks);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("checkContractsSoon", () => {
  test("alerts once the operation's block is final, about 12 seconds on, and the scheduled run doesn't again", async () => {
    watchedHere(1);
    chain.events = [accepted(101, 1000)];
    const check = checkContractsSoon(HASH);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(4_000);
    await check;
    expect(sent).toEqual(["“Muse” sold for 3 XTZ"]);
    expect(cursor()).toBe(101);

    await runWatch(new Date());
    expect(sent).toHaveLength(1);
  });

  test("the scheduled run got there first: nothing is sent again", async () => {
    watchedHere(1);
    chain.events = [accepted(101, 998)];
    const check = checkContractsSoon(HASH);
    await runWatch(new Date());
    expect(sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20_000);
    await check;
    expect(sent).toHaveLength(1);
  });

  test("while the scheduled run holds the lease it waits its turn, then checks", async () => {
    watchedHere(1);
    chain.events = [accepted(101, 1000)];
    await claimLease(db, new Date());
    const check = checkContractsSoon(HASH);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sent).toEqual([]);
    await releaseLease(db);
    await vi.advanceTimersByTimeAsync(4_000);
    await check;
    expect(sent).toHaveLength(1);
    // It gave the lease back: the next scheduled run isn't skipped.
    expect(await claimLease(db, new Date())).toBe(true);
  });

  test("two operations confirmed together are both alerted, each once", async () => {
    watchedHere(1);
    chain.events = [accepted(101, 1000), accepted(102, 1000)];
    const checks = [checkContractsSoon(HASH), checkContractsSoon(`oo${"B".repeat(49)}`)];
    await vi.advanceTimersByTimeAsync(30_000);
    await Promise.all(checks);
    expect(sent).toEqual(["2 sales, 6 XTZ for you"]); // one summary of both
    expect(cursor()).toBe(102);
  });

  test.each([
    ["has never run", null],
    ["stopped an hour ago", 60],
  ])("where the scheduled watch %s (a test server), nothing is read or sent", async (_name, minutesAgo) => {
    if (minutesAgo !== null) watchedHere(minutesAgo);
    chain.events = [accepted(101, 900)];
    await checkContractsSoon(HASH);
    expect(chain.headReads).toBe(0);
    expect(guards.claimed.size).toBe(0);
    expect(sent).toEqual([]);
  });

  test("one check an operation, and at most 20 in 10 minutes for the whole site", async () => {
    watchedHere(1);
    const first = checkContractsSoon(HASH);
    await vi.advanceTimersByTimeAsync(20_000);
    await first;
    expect(guards.counted).toEqual([{ bucket: "watch-soon-site", key: "all", limit: 20, windowMs: 600_000 }]);
    const reads = chain.headReads;
    await checkContractsSoon(HASH);
    guards.limited = true;
    await checkContractsSoon(`oo${"C".repeat(49)}`);
    expect(chain.headReads).toBe(reads);
  });

  test("a chain that doesn't move, or TzKT down, leaves it to the scheduled run without an error", async () => {
    watchedHere(1);
    chain.events = [accepted(101, 1000)];
    chain.moves = false;
    const check = checkContractsSoon(HASH);
    await vi.advanceTimersByTimeAsync(31_000);
    await expect(check).resolves.toBeUndefined();
    chain.down = true;
    await expect(checkContractsSoon(`oo${"D".repeat(49)}`)).resolves.toBeUndefined();
    expect(sent).toEqual([]);
    expect(cursor()).toBe(100);
  });

  test("TzKT answering slowly: no check starts past 30 seconds, where Netlify could cut it off halfway", async () => {
    watchedHere(1);
    chain.events = [accepted(101, 1000)];
    chain.moves = false;
    chain.slowMs = 9_000;
    setTimeout(() => {
      chain.head = 1010; // final at last, 31 seconds in
    }, 31_000);
    const check = checkContractsSoon(HASH);
    await vi.advanceTimersByTimeAsync(60_000);
    await check;
    expect(sent).toEqual([]);
    expect(cursor()).toBe(100);
    // The scheduled run finds the lease free, and alerts it.
    chain.slowMs = 0;
    await runWatch(new Date());
    expect(sent).toHaveLength(1);
  });

  test("a lease held to the end leaves it to the scheduled run", async () => {
    watchedHere(1);
    chain.events = [accepted(101, 1000)];
    await claimLease(db, new Date());
    const check = checkContractsSoon(HASH);
    await vi.advanceTimersByTimeAsync(40_000);
    await check;
    expect(sent).toEqual([]);
  });

  test("not being able to schedule it never fails the confirmation it follows", () => {
    // `after` throws outside a request.
    expect(() => scheduleContractCheck(HASH)).not.toThrow();
    expect(console.error).toHaveBeenCalled();
  });
});
