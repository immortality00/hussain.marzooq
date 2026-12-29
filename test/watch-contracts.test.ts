import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { MAX_OFFER_ALERTS } from "@/lib/nft/watch-alerts";
import type { TzktEvent } from "@/lib/server/tzkt";

// The contract check of the watch against a stand-in TzKT: where a new watch starts, that only final events count,
// paging, a security alert that reached nobody, TzKT being down for an hour and coming back, and the lease.

const { chain, sent } = vi.hoisted(() => ({
  chain: {
    events: [] as TzktEvent[],
    head: 1000,
    down: false,
    eventReads: 0,
    /** What TzKT knows each token of the collection is called, and each outside contract. */
    names: new Map<string, string>(),
    contracts: new Map<string, { name: string | null; maker: string | null; since: string | null }>(),
    /** Whether all sales are paused, and the contracts allowed to sell: null when TzKT doesn't answer. */
    paused: false,
    sellers: [] as string[] | null,
  },
  sent: [] as { title: string; body: string; kind: string; reached: boolean; failed: boolean }[],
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
    tzktTokenFacts: async (_contract: string, ids: string[]) =>
      new Map(ids.flatMap((id) => (chain.names.has(id) ? [[id, { name: chain.names.get(id)!, symbol: null, decimals: 0 }]] : []))),
    tzktContractFacts: async (address: string) => {
      up();
      return chain.contracts.get(address) ?? null;
    },
    tzktStorage: async () => ({
      administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
      guardian: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb",
      payout: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb",
      paused: chain.paused,
    }),
    tzktBigMapEntries: async () => {
      if (!chain.sellers) throw new Error("TzKT did not answer: timeout");
      return chain.sellers.map((key) => ({ key, value: {} }));
    },
  };
});
// objkt's offers and sales have their own test (watch-market.test.ts).
vi.mock("@/lib/server/watch/market", () => ({ checkMarket: async () => {} }));
vi.mock("@/lib/server/watch/deliver", () => ({
  deliverWatchAlert: async (message: { title: string; body: string }, kind: string) => {
    const outcome = delivery.next.shift() ?? { reached: true, failed: false };
    sent.push({ title: message.title, body: message.body, kind, ...outcome });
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
  chain.names.clear();
  chain.contracts.clear();
  chain.paused = false;
  chain.sellers = [TEZOS_CONTRACTS.sale, TEZOS_CONTRACTS.offers];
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
    expect(sent.map((alert) => alert.title)).toEqual(["Vote for a new payout wallet"]);
    expect(state()).toMatchObject({ cursor: vote });

    chain.head = 1001;
    await checkContracts(db, minutes(4));
    expect(sent.map((alert) => alert.title)).toEqual(["Vote for a new payout wallet", "All sales are paused"]);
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
    chain.names.set("4", "Muse");
    await checkContracts(db, T0);
    for (let id = 0; id < MAX_OFFER_ALERTS + 3; id += 1) {
      emit("offer_made", { offer_id: String(id), maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", token_id: "4", amount: "1000000", expiry: "2027-01-01T00:00:00Z" }, 990, TEZOS_CONTRACTS.offers);
    }
    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => alert.title)).toEqual([...Array.from({ length: MAX_OFFER_ALERTS - 1 }, () => "New offer: 1 XTZ for “Muse”"), "4 more offers"]);
    expect(sent.at(-1)!.body).toContain("1 XTZ for “Muse” from tz1cmeU…RgLWq, until 1 Jan 2027, 04:00 Dubai time.");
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
      ["All sales are paused", "security"],
      ["Artwork #0 sold for 1 XTZ", "routine"],
    ]);
  });

  test("reads up to 5 pages a run and carries on next run", async () => {
    await checkContracts(db, T0);
    chain.names.set("1", "Dune");
    for (let i = 0; i < 650; i += 1) emit("sale_paused", { paused: true, token_id: "1" }, 900);
    await checkContracts(db, minutes(2));
    expect(chain.eventReads).toBe(5);
    expect(state()!.cursor).toBe(chain.events[499]!.id);
    expect(sent.map((alert) => alert.title)).toEqual(["“Dune”: 500 changes"]);

    await checkContracts(db, minutes(4));
    expect(state()!.cursor).toBe(chain.events[649]!.id);
    expect(sent.at(-1)!.title).toBe("“Dune”: 150 changes");
  });

  test("a security alert that reached nobody is retried — without resending what arrived — then given up after an hour", async () => {
    await checkContracts(db, T0);
    const before = state()!.cursor;
    emit("payout_vote", { candidate: "tz1x", by_admin: true, approved: false }, 990);
    emit("sold", { paid: "1000000", buyer: "tz1a", quantity: "1", token_id: "0", recipient: "tz1a", commercial: false }, 990);

    delivery.next = [{ reached: false, failed: true }];
    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => alert.title)).toEqual(["Vote for a new payout wallet", "Artwork #0 sold for 1 XTZ"]);
    expect(state()).toMatchObject({ cursor: before, retry: { delivered: [expect.stringMatching(/^sales:\d+$/)] } });

    emit("all_paused", true, 991); // arrives while retrying: waits its turn
    await checkContracts(db, minutes(4));
    expect(sent.map((alert) => alert.title)).toEqual(["Vote for a new payout wallet", "Artwork #0 sold for 1 XTZ", "Vote for a new payout wallet"]);
    expect(state()).toMatchObject({ retry: null });

    await checkContracts(db, minutes(6));
    expect(sent.at(-1)!.title).toBe("All sales are paused");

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
    expect(sent.map((alert) => alert.title)).toEqual(["Can't read your contracts now"]);
    expect(sent[0]!.body).toBe(
      "TzKT, the service that reads them, hasn't answered for an hour, so sales and votes reach you late. Nothing is lost: you get each one when it answers."
    );

    const vote = emit("payout_vote", { candidate: "tz1x", by_admin: true, approved: false }, 990);
    chain.down = false;
    await checkContracts(db, minutes(66));
    expect(sent.map((alert) => alert.title)).toEqual(["Can't read your contracts now", "Your contracts can be read again", "Vote for a new payout wallet"]);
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

describe("the names in an alert", () => {
  const SALE_OF = (token: string) => emit("sold", { paid: "1000000", buyer: "tz1a", quantity: "1", token_id: token, recipient: "tz1a", commercial: false }, 990);
  const link = `ipfs://bafkrei${"a".repeat(52)}`;
  const minted = (token: string) =>
    emit("registered", { token_id: token, cap: "1", floor: "1000000", mint_end: null, commercial_floor: null, metadata_uri: Buffer.from(link).toString("hex") }, 990, TEZOS_CONTRACTS.collection);

  test("the media library's title comes first, then the mint's own draft, then what the token calls itself", async () => {
    memory.collections.media = [{ _id: "66f1c0ffee0000000000aa01", title: "In the library", nft: { onchain: { contract: TEZOS_CONTRACTS.collection, tokenId: 1 } } }];
    memory.collections.nft_drafts = [
      { _id: "d2", network: "shadownet", title: "Being minted", mint: { metadataUri: link, name: "Being minted" } },
      { _id: "d3", network: "shadownet", title: "Minted, not saved yet", onchain: { contract: TEZOS_CONTRACTS.collection, tokenId: 3 } },
    ];
    for (const id of ["1", "2", "3", "4"]) chain.names.set(id, `Token ${id} on TzKT`);
    await checkContracts(db, T0);
    minted("2");
    for (const id of ["1", "3", "4"]) SALE_OF(id);
    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => alert.title)).toEqual(["“Being minted” is minted", "3 sales, 3 XTZ for you"]);
    expect(sent[1]!.body).toContain("“In the library” sold for 1 XTZ");
    expect(sent[1]!.body).toContain("“Minted, not saved yet” sold for 1 XTZ");
    expect(sent[1]!.body).toContain("“Token 4 on TzKT” sold for 1 XTZ");
  });

  test("a mint TzKT hasn't read the name of yet is named by its own pinned file", async () => {
    const fetched: string[] = [];
    vi.stubGlobal("fetch", async (address: string) => (fetched.push(address), new Response(JSON.stringify({ name: "Dune" }))));
    await checkContracts(db, T0);
    minted("9");
    await checkContracts(db, minutes(2));
    vi.unstubAllGlobals();
    expect(fetched).toEqual([`https://gateway.pinata.cloud/ipfs/${link.slice("ipfs://".length)}`]);
    expect(sent.map((alert) => alert.title)).toEqual(["“Dune” is minted"]);
  });

  test("a contract outside the site is looked up; one TzKT can't tell about is still alerted, by its address", async () => {
    const outside = "KT1RJ6PbjHpwc3M5rw5s2Nbmefwbuwbdxton";
    const other = "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o";
    chain.contracts.set(outside, { name: "Old offers", maker: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", since: "2026-11-23T10:00:00Z" });
    await checkContracts(db, T0);
    emit("minter_added", outside, 990, TEZOS_CONTRACTS.collection);
    emit("minter_added", other, 990, TEZOS_CONTRACTS.collection);
    await checkContracts(db, minutes(2));
    expect(sent.map((alert) => alert.title)).toEqual(["An outside contract can sell your art", "An outside contract can sell your art"]);
    expect(sent[0]!.body).toContain("which calls itself “Old offers” and was made by your admin wallet on 23 Nov 2026.");
    expect(sent[1]!.body).toContain("The contract is KT1XnTn…KWR8o.");
  });
});

describe("what collectors can do is read with the events", () => {
  const { collection, sale, offers } = TEZOS_CONTRACTS;
  const bodies = () => sent.map((alert) => alert.body);

  test("the sale contract voted in while all sales are paused", async () => {
    Object.assign(chain, { paused: true, sellers: [sale, offers] });
    await checkContracts(db, T0);
    emit("minter_added", sale, 990, collection);
    await checkContracts(db, minutes(2));
    expect(bodies()[0]).toMatch(/Collectors can buy on your site once your admin wallet resumes all sales in Collections → Contracts → Sale\.$/);
  });

  test("sales resumed while the sale contract is out; not known, the alert is sent all the same", async () => {
    Object.assign(chain, { paused: false, sellers: [offers] });
    await checkContracts(db, T0);
    emit("all_paused", false, 990);
    await checkContracts(db, minutes(2));
    chain.sellers = null;
    emit("all_paused", false, 991);
    await checkContracts(db, minutes(4));
    expect(bodies()).toEqual([
      "Your admin wallet resumed them. Collectors can buy again once your sale contract is voted in again in Collections → Contracts → Sellers.",
      "Your admin wallet resumed them. Collectors can buy again.",
    ]);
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
