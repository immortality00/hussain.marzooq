import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { ADMIN, makeOffer, newMarketChain, offerValue, type MarketChain } from "@/test/support/market-chain";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The NFT window's history and resale listings, and a connected wallet's holdings: public, read-only routes.

const { limits, chain, later } = vi.hoisted(() => ({
  later: [] as (() => unknown)[],
  limits: { limited: new Set<string>() },
  chain: { failing: false, objktFailing: false, calls: [] as Record<string, string>[], market: null as unknown },
}));

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => void later.push(task) }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn(), unstable_cache: <T,>(read: T) => read }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async ({ bucket }: { bucket: string }) => ({ limited: limits.limited.has(bucket) }),
}));
vi.mock("@/lib/server/tzkt-market", async () => (await import("@/test/support/market-chain")).marketReads(() => chain.market as MarketChain));
vi.mock("@/lib/server/tzkt", () => ({
  tzktAppliedCalls: async (query: Record<string, string>) => {
    if (chain.failing) throw new Error("TzKT did not answer: timeout");
    chain.calls.push(query);
    if (query.entrypoint === "register") {
      return [{ id: 1, hash: "oReg", level: 1, timestamp: "2026-12-01T13:55:30Z", sender: TEZOS_CONTRACTS.creator, amount: 0, entrypoint: "register", value: {} }];
    }
    // A purchase is the collection's buy, naming the sale contract.
    if (query.target === TEZOS_CONTRACTS.collection && query.entrypoint === "buy") {
      return [
        { id: 3, hash: "oBuy", level: 3, timestamp: "2026-12-01T14:05:06Z", sender: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amount: 4_000_000, entrypoint: "buy", value: { seller: TEZOS_CONTRACTS.sale, quantity: "2", token_id: "4", recipient: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", commercial: false } },
      ];
    }
    if (query.target === TEZOS_CONTRACTS.sale && query["parameter.token_id"]) {
      return [
        // The collection's report of that purchase to the sale contract: never a row of its own.
        { id: 4, hash: "oBuy", level: 3, timestamp: "2026-12-01T14:05:06Z", sender: TEZOS_CONTRACTS.collection, amount: 0, entrypoint: "record", value: { buyer: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", quantity: "2", token_id: "4", recipient: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", commercial: false, paid: "4000000" } },
        { id: 2, hash: "oSale", level: 2, timestamp: "2026-12-01T13:57:54Z", sender: TEZOS_CONTRACTS.creator, amount: 0, entrypoint: "set_sale", value: { price: "2000000", token_id: "4" } },
      ];
    }
    return [];
  },
  // The copies made at registration, held by the collection, then two handed over by the purchase.
  tzktTokenTransfers: async () => [
    { timestamp: "2026-12-01T14:05:06Z", from: TEZOS_CONTRACTS.collection, to: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amount: 2, hash: "oBuy" },
    { timestamp: "2026-12-01T13:55:30Z", from: null, to: TEZOS_CONTRACTS.collection, amount: 10, hash: "oReg" },
  ],
  // What the finder of objkt's offers and their alerts read.
  tzktBigMapValues: async (_contract: string, map: string, keys: string[]) =>
    new Map(keys.map((key) => [key, map === "royalties" ? "1000" : { cap: "5", minted: "5", sold: "2", closed: false, mint_end: null, floor: "1000000", retired: false, history_count: "0", commercial_floor: null, commercial: false }])),
  tzktStorage: async () => ({ administrator: ADMIN }),
  tzktWalletTokens: async () => {
    if (chain.failing) throw new Error("TzKT answered 500.");
    return new Map([["4", 2]]);
  },
  // An offer of 5 tez on token 4, made and still standing (NFT3i).
  tzktOfferEvents: async () => {
    if (chain.failing) throw new Error("TzKT answered 500.");
    return [
      {
        tag: "offer_made",
        payload: { offer_id: "0", maker: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", token_id: "4", amount: "5000000", expiry: "2026-12-08T14:10:00Z" },
        timestamp: "2026-12-01T14:10:00Z",
        hash: "oOffer",
      },
    ];
  },
  tzktOffersFor: async (ids: number[]) => {
    if (chain.failing) throw new Error("TzKT answered 500.");
    const offer = { id: 0, maker: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", amountMutez: 5_000_000, expiry: "2026-12-08T14:10:00Z" };
    return new Map(ids.map((id) => [id, id === 4 ? [offer] : []]));
  },
  tzktOfferRoyalty: async () => 1000,
  // Bought 3 of token 4 and 1 of token 5, whatever it holds now (it sent some away).
  tzktWalletBought: async () => {
    if (chain.failing) throw new Error("TzKT answered 500.");
    return new Map([["4", 3], ["5", 1]]);
  },
}));
vi.mock("@/lib/server/objkt", () => ({
  objktMarketEvents: async () => {
    if (chain.objktFailing) throw new Error("objkt did not answer");
    return [];
  },
  objktActiveListings: async (ids: string[]) => {
    if (chain.objktFailing) throw new Error("objkt did not answer");
    return new Map(ids.map((id) => [id, [{ seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 9_000_000, editions: 1, marketplace: "objktcom" }]]));
  },
}));

import { POST as activity } from "@/app/api/nft/[id]/activity/route";
import { POST as holdings } from "@/app/api/nft/holdings/route";
import { forgetActivity } from "@/lib/server/nft-activity";
import { readPublicHistories } from "@/lib/server/nft-histories";
import { forgetMarketSync } from "@/lib/server/nft-market-sync";
import { keepHistory, readKeptHistories } from "@/lib/server/nft-kept";

const ID = new ObjectId("64b0000000000000000c0113");
const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: typeof body === "string" ? body : JSON.stringify(body),
});
const askActivity = (id = String(ID), init = json({})) =>
  activity(new Request("http://localhost/api/nft/x/activity", init), { params: Promise.resolve({ id }) });
const askHoldings = (body: unknown, headers: Record<string, string> = {}) =>
  holdings(new Request("http://localhost/api/nft/holdings", json(body, headers)));

beforeEach(() => {
  forgetActivity();
  later.length = 0;
  limits.limited.clear();
  Object.assign(chain, { failing: false, objktFailing: false, calls: [], market: newMarketChain() });
  forgetMarketSync();
  resetMemoryDb({
    media: [
    {
      _id: ID,
      title: "test1",
      categories: ["nft"],
      isPublic: true,
      nft: { onchain: { contract: TEZOS_CONTRACTS.collection, tokenId: 4, metadataUri: "ipfs://bafkreie2emintededition" } },
    },
    ],
  });
});

describe("POST /api/nft/[id]/activity", () => {
  test("an offer made on objkt shows in the window that finds it, and has its alert before any admin screen looks", async () => {
    const market = chain.market as MarketChain;
    makeOffer(market, 120, offerValue(3));
    const body = await (await askActivity()).json();
    expect(body.marketOffers).toMatchObject([{ id: 120, amountMutez: 3_000_000, currency: "XTZ" }]);
    for (const task of later.splice(0)) await task();
    const alerts = () => (memory.collections.admin_alerts ?? []) as { title: string; normalAt: Date | null }[];
    expect(alerts()).toMatchObject([{ title: "New offer on objkt: 3 XTZ for “test1”", normalAt: null }]);
    // Accepted on objkt meanwhile: the next look ends it.
    market.open.clear();
    forgetMarketSync();
    expect((await (await askActivity()).json()).marketOffers).toEqual([]);
    for (const task of later.splice(0)) await task();
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]!.normalAt).not.toBeNull();
  });

  test("the artwork's history from the chain and its valid resale listings", async () => {
    const response = await askActivity();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.history.map((row: { event: string }) => row.event)).toEqual(["offer-made", "collected", "listed", "created"]);
    expect(body.offers).toEqual([{ id: 0, maker: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", amountMutez: 5_000_000, expiry: "2026-12-08T14:10:00Z" }]);
    expect(body.offersRoyalty).toBe(1000);
    // None made on objkt (their own tests: nft-market-offers.test.ts).
    expect(body.marketOffers).toEqual([]);
    expect(body.resale).toEqual([{ seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 9_000_000, editions: 1, marketplace: "objktcom" }]);
    // The sale contract's listings, and the collection's purchases, retirement and close.
    expect(chain.calls.filter((query) => query.target === TEZOS_CONTRACTS.sale)).toHaveLength(2);
    expect(chain.calls.some((query) => query["target.in"])).toBe(false);
    expect(chain.calls.find((query) => query["entrypoint.in"] === "retire,close")?.target).toBe(TEZOS_CONTRACTS.collection);
    // The registration is found by its metadata link, written as the contract holds it (hex).
    expect(chain.calls.find((query) => query.entrypoint === "register")?.["parameter.metadata_uri"]).toMatch(/^697066733a2f2f/);
  });

  test("objkt not answering leaves the marketplace side out; the chain's history still shows", async () => {
    chain.objktFailing = true;
    const body = await (await askActivity()).json();
    expect(body.history).toHaveLength(4);
    expect(body.resale).toEqual([]);
    // Without its marketplace rows it isn't kept for the next window.
    for (const task of later.splice(0)) await task();
    expect(await readKeptHistories(memoryDb as never, [4])).toEqual(new Map());
    expect((memory.collections.nft_chain ?? []).filter((doc) => !String(doc._id).startsWith("market-offers:"))).toEqual([]);
  });

  test("the history read is kept, and the page's kept histories hold it — a hidden artwork's never", async () => {
    await askActivity();
    for (const task of later.splice(0)) await task();
    const kept = await readKeptHistories(memoryDb as never, [4]);
    expect(kept.get(4)!.history.map((row) => row.event)).toEqual(["offer-made", "collected", "listed", "created"]);
    expect(Object.keys(await readPublicHistories())).toEqual([String(ID)]);
    memory.collections.media![0]!.isPublic = false;
    expect(await readPublicHistories()).toEqual({});
  });

  test("the same history kept again is no change, so the page's copy isn't made again", async () => {
    const rows = [{ event: "created", hash: "oReg" }] as never;
    expect(await keepHistory(memoryDb as never, 4, rows, new Date())).toBe(true);
    expect(await keepHistory(memoryDb as never, 4, rows, new Date())).toBe(false);
  });

  test("refusals: another site, a bad id, a body that isn't JSON, too many requests, unknown artwork, TzKT down", async () => {
    expect((await askActivity(String(ID), json({}, { Origin: "https://evil.example" }))).status).toBe(403);
    expect((await askActivity("nope")).status).toBe(400);
    expect((await askActivity(String(ID), json("[1"))).status).toBe(400);
    expect((await askActivity(new ObjectId().toHexString())).status).toBe(404);
    limits.limited.add("nft-activity");
    expect((await askActivity()).status).toBe(429);
    limits.limited.clear();
    chain.failing = true;
    const down = await askActivity();
    expect(down.status).toBe(502);
    expect(await down.json()).toMatchObject({ error: "The chain can't be read right now. Try again shortly." });
  });
});

describe("POST /api/nft/holdings", () => {
  test("a wallet's copies, and what it has bought on the sale contract, by token id", async () => {
    const response = await askHoldings({ wallet: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq" });
    expect(await response.json()).toEqual({ ok: true, owned: { 4: 2 }, bought: { 4: 3, 5: 1 } });
  });

  test("refusals: not a wallet address, another site, too many requests, TzKT down", async () => {
    for (const wallet of ["", "tz1short", TEZOS_CONTRACTS.collection, 42, "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLW0"]) {
      expect((await askHoldings({ wallet })).status).toBe(400);
    }
    expect((await askHoldings({ wallet: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq" }, { Origin: "https://evil.example" })).status).toBe(403);
    limits.limited.add("nft-holdings-site");
    expect((await askHoldings({ wallet: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq" })).status).toBe(429);
    limits.limited.clear();
    chain.failing = true;
    forgetActivity();
    expect((await askHoldings({ wallet: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq" })).status).toBe(502);
  });
});
