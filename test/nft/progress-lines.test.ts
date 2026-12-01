import { describe, expect, test } from "vitest";
import { linesInOrder, PROGRESS_LINES, type LinePool } from "@/lib/nft/progress-lines";

// The lines under a mint's or a purchase's progress: a new order every transaction (its seed), every line kept.

const POOLS = Object.keys(PROGRESS_LINES) as LinePool[];
const BANNED = /\b(just|really|very|quite|simply|truly|amazing|stunning|passionate|journey)\b/i;

describe("progress lines", () => {
  test("each pool has several lines, none repeated, none of the banned words", () => {
    for (const pool of POOLS) {
      const lines = PROGRESS_LINES[pool];
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(new Set(lines).size).toBe(lines.length);
      for (const line of lines) expect(line).not.toMatch(BANNED);
    }
  });

  test("one seed, one order — every line in it; another seed, another order", () => {
    for (const pool of POOLS) {
      const order = linesInOrder(pool, 0.42);
      expect(linesInOrder(pool, 0.42)).toEqual(order);
      expect([...order].sort()).toEqual([...PROGRESS_LINES[pool]].sort());
    }
    const orders = new Set([0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((seed) => linesInOrder("chain", seed).join("|")));
    expect(orders.size).toBeGreaterThan(3);
  });
});
