import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { MAX_OFFER_ALERTS } from "@/lib/nft/watch-alerts";
import type { TzktEvent } from "@/lib/server/tzkt";

// The contract check of the watch against a stand-in TzKT: where a new watch starts, that only final events count,
// paging, a security alert that reached nobody, TzKT being down for an hour and coming back, and the lease.

const { chain, sent } = vi.hoisted(() => ({
  chain: { events: [] as TzktEvent[], head: 1000, down: false, eventReads: 0 },
  sent: [] as { title: string; kind: string; reached: boolean; failed: boolean }[],
}));
const delivery = vi.hoisted(() => ({ next: [] as { reached: boolean; failed: boolean }[] }));

vi.mock("@/lib/server/db", () => ({ getDb: async () => memoryDb }));
vi.mock("@/lib/server/tzkt", () => {
  const up = () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
  };
  return {
    tzktHeadLevel: async () => (up(), chain.head),
    tzktNewestEventId: async (_contracts: string[], maxLevel: number) => {
      up();
      return chain.events.filter((event) => event.level <= maxLevel).at(-1)?.id ?? 0;
    },
    tzktContractEvents: async (_contracts: string[], afterId: number, limit: number) => {
      up();
      chain.eventReads += 1;
      return { events: chain.events.filter((event) => event.id > afterId).slice(0, limit), head: chain.head };
    },
    tzktTransactionOrigins: async (ids: number[]) => new Map(ids.map((id) => [id, { hash: `op${id}`, signer: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP" }])),
    tzktStorage: async () => ({ administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", guardian: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", payout: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb" }),
  };
});
vi.mock("@/lib/server/watch/deliver", () => ({
  deliverWatchAlert: async (message: { title: string }, kind: string) => {
    const outcome = delivery.next.shift() ?? { reached: true, failed: false };
    sent.push({ title: message.title, kind, ...outcome });
    return outcome;
  },
  undelivered: (outcome: { reached: boolean; failed: boolean }) => !outcome.reached && outcome.failed,
}));

import { keepOfferAlerts, offerRecordKey } from "@/lib/server/alerts/offers";
import { checkContracts } from "@/lib/server/watch/contracts";
import { claimLease, contractsStateId, releaseLease } from "@/lib/server/watch/state";
import { runWatch } from "@/lib/server/watch/run";

const db = memoryDb as unknown as Db;
const STATE_ID = contractsStateId();
const state = () => memory.collections.watch_state?.find((doc) => doc._id === STATE_ID) as Record<string, unknown> | undefined;
const T0 = new Date("2026-12-02T10:00:00Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

let nextId = 827_000;
function emit(tag: string, payload: unknown, level: number, contract: string = TEZOS_CONTRACTS.sale) {
  nextId += 1;
  chain.events.push({ id: nextId, level, timestamp: "2026-12-02T09:50:00Z", contract, tag, payload, transactionId: nextId * 10 });
  return nextId;
}

beforeEach(() => {
  resetMemoryDb();
  chain.events = [];
  chain.head = 1000;
  chain.down = false;
  chain.eventReads = 0;
  sent.length = 0;
  delivery.next = [];
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("checkContracts", () => {
  test("a watch with no history starts at the newest final event and alerts nothing", async () => {
    emit("all_paused", true, 990);
    const final = emit("all_paused", false, 998);
    emit("all_paused", true, 999); // one block on top: not final yet
    await checkContracts(db, T0);
    expect(sent).toEqual([]);
    expect(state()).toMatchObject({ cursor: final, failingSince: null, retry: null });
  });

  test("new final events are alerted once; one not final yet waits for its block to settle", async () => {
    await checkContracts(db, T0);
    const vote = emit("payout_vote", { candidate: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", by_admin: true, approved: false }, 997);
    const later = emit("all_paused", true, 999);

    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => alert.title)).toEqual(["Payout vote"]);
    expect(state()).toMatchObject({ cursor: vote });

    chain.head = 1001;
    await checkContracts(db, minutes(4));
    expect(sent.map((alert) => alert.title)).toEqual(["Payout vote", "All sales paused"]);
    expect(state()).toMatchObject({ cursor: later });

    await checkContracts(db, minutes(6));
    expect(sent).toHaveLength(2);
  });

  test("an offer whose alert the site already keeps is still sent, once, on that same alert", async () => {
    await checkContracts(db, T0);
    const offer = { id: 7, maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amountMutez: 3_000_000, expiry: "2027-01-01T00:00:00Z" };
    await keepOfferAlerts(db, [{ tokenId: 4, title: "Muse", offers: [offer] }], minutes(1));
    emit("offer_made", { offer_id: "7", maker: offer.maker, token_id: "4", amount: "3000000", expiry: offer.expiry }, 990, TEZOS_CONTRACTS.offers);
    await checkContracts(db, minutes(2));
    await checkContracts(db, minutes(4));
    expect(sent).toHaveLength(1);
    expect(memory.collections.admin_alerts!.map((doc) => doc.key)).toEqual([offerRecordKey(7)]);
  });

  test(`a flood of offers: ${MAX_OFFER_ALERTS} messages at most in one check, and every offer still has its own alert`, async () => {
    await checkContracts(db, T0);
    for (let id = 0; id < MAX_OFFER_ALERTS + 3; id += 1) {
      emit("offer_made", { offer_id: String(id), maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", token_id: "4", amount: "1000000", expiry: "2027-01-01T00:00:00Z" }, 990, TEZOS_CONTRACTS.offers);
    }
    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => alert.title)).toEqual([...Array.from({ length: MAX_OFFER_ALERTS - 1 }, () => "Offer — token #4"), "4 more offers"]);
    expect(sent.every((alert) => alert.kind === "routine")).toBe(true);
    expect(memory.collections.admin_alerts!.map((doc) => doc.key)).toEqual(Array.from({ length: MAX_OFFER_ALERTS + 3 }, (_, id) => offerRecordKey(id)));

    await checkContracts(db, minutes(4));
    expect(sent).toHaveLength(MAX_OFFER_ALERTS);
  });

  test("sales are routine; control events are security", async () => {
    await checkContracts(db, T0);
    emit("sold", { paid: "1000000", buyer: "tz1a", quantity: "1", token_id: "0", recipient: "tz1a", commercial: false }, 990);
    emit("all_paused", true, 990);
    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => [alert.title, alert.kind])).toEqual([
      ["All sales paused", "security"],
      ["Sold — token #0", "routine"],
    ]);
  });

  test("reads up to 5 pages a run and carries on next run", async () => {
    await checkContracts(db, T0);
    for (let i = 0; i < 650; i += 1) emit("sale_paused", { paused: true, token_id: "1" }, 900);
    await checkContracts(db, minutes(2));
    expect(chain.eventReads).toBe(5);
    expect(state()!.cursor).toBe(chain.events[499]!.id);
    expect(sent.map((alert) => alert.title)).toEqual(["500 artwork changes"]);

    await checkContracts(db, minutes(4));
    expect(state()!.cursor).toBe(chain.events[649]!.id);
    expect(sent.at(-1)!.title).toBe("150 artwork changes");
  });

  test("a security alert that reached nobody is retried — without resending what arrived — then given up after an hour", async () => {
    await checkContracts(db, T0);
    const before = state()!.cursor;
    emit("payout_vote", { candidate: "tz1x", by_admin: true, approved: false }, 990);
    emit("sold", { paid: "1000000", buyer: "tz1a", quantity: "1", token_id: "0", recipient: "tz1a", commercial: false }, 990);

    delivery.next = [{ reached: false, failed: true }];
    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => alert.title)).toEqual(["Payout vote", "Sold — token #0"]);
    expect(state()).toMatchObject({ cursor: before, retry: { delivered: [expect.stringMatching(/^sales:\d+$/)] } });

    emit("all_paused", true, 991); // arrives while retrying: waits its turn
    await checkContracts(db, minutes(4));
    expect(sent.map((alert) => alert.title)).toEqual(["Payout vote", "Sold — token #0", "Payout vote"]);
    expect(state()).toMatchObject({ retry: null });

    await checkContracts(db, minutes(6));
    expect(sent.at(-1)!.title).toBe("All sales paused");

    emit("all_paused", false, 992);
    delivery.next = Array.from({ length: 40 }, () => ({ reached: false, failed: true }));
    for (let minute = 8; minute <= 66; minute += 2) await checkContracts(db, minutes(minute));
    expect(state()!.retry).not.toBeNull();
    await checkContracts(db, minutes(68));
    expect(state()).toMatchObject({ cursor: chain.events.at(-1)!.id, retry: null });
  });

  test("nobody set up to receive alerts isn't a failure: the cursor moves on", async () => {
    await checkContracts(db, T0);
    const vote = emit("payout_vote", { candidate: "tz1x", by_admin: true, approved: false }, 990);
    delivery.next = [{ reached: false, failed: false }];
    await checkContracts(db, minutes(2));
    expect(state()).toMatchObject({ cursor: vote, retry: null });
  });

  test("TzKT down: one alert after an hour, one when it answers again, and nothing in between is lost", async () => {
    await checkContracts(db, T0);
    chain.down = true;
    for (let minute = 2; minute < 62; minute += 2) await checkContracts(db, minutes(minute));
    expect(sent).toEqual([]);
    expect(state()).toMatchObject({ failingSince: minutes(2), failingAlerted: false });

    await checkContracts(db, minutes(62));
    await checkContracts(db, minutes(64));
    expect(sent.map((alert) => alert.title)).toEqual(["Contract checks stopped"]);

    const vote = emit("payout_vote", { candidate: "tz1x", by_admin: true, approved: false }, 990);
    chain.down = false;
    await checkContracts(db, minutes(66));
    expect(sent.map((alert) => alert.title)).toEqual(["Contract checks stopped", "Contract checks work again", "Payout vote"]);
    expect(state()).toMatchObject({ cursor: vote, failingSince: null, failingAlerted: false });
  });

  test("TzKT down before the first read: the watch starts once it answers", async () => {
    chain.down = true;
    await checkContracts(db, T0);
    expect(state()).toMatchObject({ cursor: null, failingSince: T0 });
    chain.down = false;
    emit("all_paused", true, 990);
    await checkContracts(db, minutes(2));
    expect(state()).toMatchObject({ cursor: chain.events[0]!.id, failingSince: null });
    expect(sent).toEqual([]);
  });
});

describe("the lease", () => {
  test("one run at a time; a crashed run's lease ends after 90 seconds", async () => {
    expect(await claimLease(db, T0)).toBe(true);
    expect(await claimLease(db, new Date(T0.getTime() + 30_000))).toBe(false);
    expect(await claimLease(db, new Date(T0.getTime() + 91_000))).toBe(true);
    await releaseLease(db);
    expect(await claimLease(db, new Date(T0.getTime() + 92_000))).toBe(true);
  });

  test("runWatch skips while another run holds the lease, and never throws", async () => {
    await claimLease(db, new Date());
    await runWatch();
    expect(state()).toBeUndefined();
    await releaseLease(db);

    memory.failWritesTo.add("watch_state");
    await expect(runWatch()).resolves.toBeUndefined();
  });
});
