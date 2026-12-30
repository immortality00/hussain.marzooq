import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The NFT page's Buy panel asks this public route for an artwork as the chain holds it now, and — with a
// purchase's hash — whether TzKT shows that purchase applied. Every fact comes from TzKT, never the browser.

const { chain, later, limits, revalidated } = vi.hoisted(() => ({
  chain: {
    bigmaps: new Map<string, unknown>(),
    holders: 0,
    paused: false,
    group: [] as Record<string, unknown>[],
    down: false,
    /** What the wallet asked about has bought on the sale contract, by token id. */
    bought: new Map<string, number>(),
    reads: 0,
    /** objkt's marketplace asks, by id, and the listings objkt's indexer shows (NFT3h). */
    asks: new Map<string, unknown>(),
    listings: [] as Record<string, unknown>[],
    /** The offers still holding tez on token 4 (NFT3i). */
    offers: [] as Record<string, unknown>[],
  },
  later: [] as (() => unknown)[],
  limits: new Set<string>(),
  revalidated: [] as string[],
}));

vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async ({ bucket }: { bucket: string }) => ({ limited: limits.has(bucket), count: 1, resetAt: "" }),
}));
vi.mock("@/lib/server/public-profile-links", () => ({ publicProfileSlugs: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: (path: string, type?: string) => revalidated.push(`${path}:${type ?? ""}`) }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: (task: () => unknown) => void later.push(task) }));
// No offer is left open on objkt.
vi.mock("@/lib/server/tzkt-market", () => ({
  tzktMarketOfferCalls: async () => ({ calls: [], head: 1000 }),
  tzktMarketOffers: async () => new Map(),
  tzktWrappedFunds: async () => new Map(),
}));
vi.mock("@/lib/server/tzkt", () => {
  const up = () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
  };
  return {
    tzktStorage: async () => (up(), { paused: chain.paused }),
    tzktHeadLevel: async () => (up(), 6_166_000),
    tzktBigMapValue: async (_contract: string, map: string, key: string) => {
      up();
      if (map === "editions") chain.reads += 1;
      return chain.bigmaps.get(`${map}:${key}`) ?? null;
    },
    tzktTokenCounts: async (_contract: string, ids: string[]) => (up(), new Map(ids.map((id) => [id, { holders: chain.holders, burned: 0 }]))),
    tzktGroupTransactions: async () => (up(), chain.group),
    // Offer 7 was on token 4, offer 8 on token 9 (TzKT keeps a removed key's last value).
    tzktOfferToken: async (id: number) => (up(), id === 7 ? 4 : id === 8 ? 9 : null),
    tzktWalletTokens: async () => (up(), new Map<string, number>()),
    tzktWalletBought: async () => (up(), chain.bought),
    tzktOffersFor: async () => (up(), new Map([[4, chain.offers]])),
    tzktOfferRoyalty: async () => (up(), 1000),
    tzktBigMapValues: async (_contract: string, _map: string, keys: string[]) =>
      (up(), new Map(keys.filter((key) => chain.asks.has(key)).map((key) => [key, chain.asks.get(key)]))),
  };
});
vi.mock("@/lib/server/objkt", () => ({
  objktActiveListings: async (ids: string[]) => new Map(ids.map((id) => [id, chain.listings])),
}));

const soon = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/watch/soon", () => ({ scheduleContractCheck: soon }));

import { POST } from "@/app/api/nft/[id]/listing/route";
import { forgetListingReads, READ_EVERY_MS } from "@/lib/server/nft-listing";
import { forgetActivity } from "@/lib/server/nft-activity";
import { offerRecordKey } from "@/lib/server/alerts/offers";

const NOW = new Date("2026-11-30T12:00:00Z");
const ARTWORK = new ObjectId();
const HIDDEN = new ObjectId();
const ELSEWHERE = new ObjectId();
const HASH = `oo${"A".repeat(49)}`;
// v4: the 10 copies exist from registration, held by the collection; 2 have sold.
const EDITION = { cap: "10", floor: "1000000", minted: "10", sold: "2", closed: false, retired: false, mint_end: null, commercial: false, history_count: "0", commercial_floor: null };
const SALE = { end: null, price: "2500000", start: "2026-11-30T10:00:00Z", paused: false, max_per_wallet: "3" };

const minted = (_id: ObjectId, over: Record<string, unknown> = {}) => ({
  _id,
  title: "Edition",
  categories: ["nft"],
  isPublic: true,
  createdAt: new Date("2026-11-29T00:00:00Z"),
  mint: { royaltyPercent: 10, licenceVersion: "2.0", floorMutez: 1_000_000 },
  nft: {
    currency: "XTZ",
    editionType: "limited",
    status: "coming-soon",
    price: null,
    onchain: { network: "shadownet", contract: TEZOS_CONTRACTS.collection, tokenId: 4, metadataUri: "ipfs://x" },
  },
  ...over,
});

const post = (id: string, body: unknown = {}, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3200/api/nft/x/listing", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { host: "localhost:3200", "content-type": "application/json", ...headers },
    }),
    { params: Promise.resolve({ id }) }
  );

const stored = () => memory.collections.media.find((doc) => String(doc._id) === String(ARTWORK))!.nft as Record<string, unknown>;
// As lib/server/tzkt.ts hands them over (TzktTransaction): a purchase is the collection's buy, naming the sale; a
// holder's commercial rights, the sale's buy_commercial_rights.
const buy = (status: string, tokenId = "4", entrypoint = "buy") => ({
  hash: HASH,
  level: 1,
  status,
  sender: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq",
  target: entrypoint === "buy" ? TEZOS_CONTRACTS.collection : TEZOS_CONTRACTS.sale,
  entrypoint,
  value: entrypoint === "buy" ? { seller: TEZOS_CONTRACTS.sale, token_id: tokenId, quantity: "1", recipient: "tz1x", commercial: false } : tokenId,
  errors: status === "applied" ? [] : ["michelson_v1.script_rejected"],
});
// The collection reporting the purchase to the sale contract, inside the same group.
const internal = (status: string) => ({
  ...buy(status),
  sender: TEZOS_CONTRACTS.collection,
  target: TEZOS_CONTRACTS.sale,
  entrypoint: "record",
  value: { buyer: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", token_id: "4", quantity: "1", recipient: "tz1x", commercial: false, paid: "2500000" },
});

beforeEach(() => {
  vi.stubEnv("NFT_TEST_MINTING", "1");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  forgetListingReads();
  forgetActivity();
  Object.assign(chain, { holders: 0, paused: false, group: [], down: false, reads: 0, bought: new Map(), asks: new Map(), listings: [], offers: [] });
  later.length = 0;
  soon.mockClear();
  chain.bigmaps = new Map<string, unknown>([
    ["editions:4", EDITION],
    ["sales:4", SALE],
  ]);
  limits.clear();
  revalidated.length = 0;
  resetMemoryDb({
    media: [
      minted(ARTWORK),
      minted(HIDDEN, { isPublic: false }),
      { _id: ELSEWHERE, title: "Muse", categories: ["nft"], isPublic: true, nft: { currency: "XTZ", editionType: "1/1", status: "available", price: 40 } },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("refusals before anything is read", () => {
  test("another site, a malformed id, body or hash", async () => {
    expect((await post(String(ARTWORK), {}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post("not-an-id")).status).toBe(400);
    expect((await post(String(ARTWORK), "not json")).status).toBe(400);
    expect((await post(String(ARTWORK), [1, 2])).status).toBe(400);
    expect((await post(String(ARTWORK), { hash: "op123" })).status).toBe(400);
    expect((await post(String(ARTWORK), { hash: 42 })).status).toBe(400);
    expect((await post(String(ARTWORK), { hash: "A".repeat(5_000) })).status).toBe(400);
    for (const wallet of ["", "tz1short", 42, TEZOS_CONTRACTS.sale, "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLW0", "A".repeat(5_000)]) {
      expect((await post(String(ARTWORK), { wallet })).status).toBe(400);
    }
    expect(chain.reads).toBe(0);
  });

  test("nothing is sold where minting isn't open (hussain.art while the contracts are on a test network)", async () => {
    vi.stubEnv("NFT_TEST_MINTING", "");
    const res = await post(String(ARTWORK));
    expect(res.status).toBe(404);
    expect(chain.reads).toBe(0);
  });

  test("only a public NFT minted here: hidden, unknown and NFTs sold elsewhere are not found", async () => {
    for (const id of [HIDDEN, ELSEWHERE, new ObjectId()]) {
      expect((await post(String(id))).status).toBe(404);
    }
    expect(chain.reads).toBe(0);
  });

  test("limited per visitor and for the whole site", async () => {
    limits.add("nft-listing");
    expect((await post(String(ARTWORK))).status).toBe(429);
    limits.clear();
    limits.add("nft-listing-site");
    expect((await post(String(ARTWORK))).status).toBe(429);
    expect(chain.reads).toBe(0);
  });
});

describe("the artwork as the chain holds it now", () => {
  test("keeps the fresh facts, refreshes the NFT pages, and answers the public item", async () => {
    // TzKT counts the collection, still holding 8 copies, among 3 holders: 2 collectors.
    chain.holders = 3;
    const body = await (await post(String(ARTWORK))).json();
    expect(body).toMatchObject({
      ok: true,
      state: "read",
      item: {
        nft: { status: "available", price: 2.5, editionsTotal: 10, editionsRemaining: 8 },
        token: { tokenId: 4, collectHere: true, priceMutez: 2_500_000, holders: 2, facts: { sale: { maxPerWallet: 3 } } },
      },
    });
    expect(stored()).toMatchObject({ status: "available", chain: { sold: 2, holders: 2 } });
    expect(revalidated).toEqual(["/(site)/nft:layout", "/(play)/nft:layout", "/play:layout"]);
  });

  test("with a wallet: how many copies it has bought of this artwork (0 when none), for its limit per wallet", async () => {
    chain.bought = new Map([["4", 2], ["9", 5]]);
    expect(await (await post(String(ARTWORK), { wallet: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq" })).json()).toMatchObject({ ok: true, state: "read", bought: 2 });
    forgetActivity();
    chain.bought = new Map([["9", 5]]);
    expect(await (await post(String(ARTWORK), { wallet: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq" })).json()).toMatchObject({ bought: 0 });
    // Without one, nothing about any wallet is read or answered.
    expect((await (await post(String(ARTWORK))).json()).bought).toBeUndefined();
  });

  test("read again within 10 s: the stored facts answer, TzKT isn't asked", async () => {
    await post(String(ARTWORK));
    expect(chain.reads).toBe(1);
    chain.bigmaps.set("sales:4", { ...SALE, price: "3000000" });
    expect((await (await post(String(ARTWORK))).json()).item.token.priceMutez).toBe(2_500_000);
    expect(chain.reads).toBe(1);
    vi.setSystemTime(new Date(NOW.getTime() + READ_EVERY_MS + 1));
    expect((await (await post(String(ARTWORK))).json()).item.token.priceMutez).toBe(3_000_000);
    expect(chain.reads).toBe(2);
  });

  test("nothing changed on-chain: nothing written, no page refreshed", async () => {
    await post(String(ARTWORK));
    revalidated.length = 0;
    vi.setSystemTime(new Date(NOW.getTime() + READ_EVERY_MS + 1));
    await post(String(ARTWORK));
    expect(revalidated).toEqual([]);
  });

  test("TzKT down: a plain 502, nothing stored", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    chain.down = true;
    const res = await post(String(ARTWORK));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "The chain can't be read right now. Try again shortly." });
    expect(stored().chain).toBeUndefined();
  });
});

describe("a purchase's confirmation", () => {
  test("only a confirmed operation starts the contract check that alerts the admin, even when the artwork can't be re-read", async () => {
    await post(String(ARTWORK));
    await post(String(ARTWORK), { hash: HASH });
    for (const group of [[buy("backtracked"), internal("failed")], [buy("applied", "9")]]) {
      chain.group = group;
      await post(String(ARTWORK), { hash: HASH });
    }
    expect(soon).not.toHaveBeenCalled();
    chain.group = [buy("applied"), internal("applied")];
    await post(String(ARTWORK), { hash: HASH });
    expect(soon.mock.calls).toEqual([[HASH]]);
    chain.bigmaps.clear();
    await post(String(ARTWORK), { hash: HASH });
    expect(soon).toHaveBeenCalledTimes(2);
  });

  test("not indexed yet: pending, and the token isn't re-read", async () => {
    // The latest block comes with it, for the buyer's progress view.
    expect(await (await post(String(ARTWORK), { hash: HASH })).json()).toEqual({ ok: true, state: "pending", head: 6_166_000 });
    expect(chain.reads).toBe(0);
  });

  test("anything in the group not applied: failed — the group is all-or-nothing", async () => {
    chain.group = [buy("backtracked"), internal("failed")];
    expect(await (await post(String(ARTWORK), { hash: HASH })).json()).toEqual({ ok: true, state: "failed" });
  });

  test("an operation that bought something else isn't this artwork's purchase", async () => {
    chain.group = [buy("applied", "9")];
    expect(await (await post(String(ARTWORK), { hash: HASH })).json()).toEqual({ ok: true, state: "unrelated" });
  });

  test("applied: the token is re-read at once, even right after another read", async () => {
    await post(String(ARTWORK));
    chain.bigmaps.set("editions:4", { ...EDITION, sold: "3" });
    chain.group = [buy("applied"), internal("applied")];
    const body = await (await post(String(ARTWORK), { hash: HASH })).json();
    expect(body).toMatchObject({ ok: true, state: "confirmed", item: { nft: { editionsRemaining: 7 }, token: { facts: { edition: { sold: 3 } } } } });
    expect(chain.reads).toBe(2);
    expect(stored()).toMatchObject({ chain: { sold: 3 } });
  });

  test("a holder's commercial rights are confirmed the same way", async () => {
    chain.group = [buy("applied", "4", "buy_commercial_rights")];
    expect((await (await post(String(ARTWORK), { hash: HASH })).json()).state).toBe("confirmed");
  });
  test("a send or a burn of its copies is confirmed too; one of another artwork isn't", async () => {
    const holder = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    const send = (tokenId: string) => ({
      ...buy("applied"),
      target: TEZOS_CONTRACTS.collection,
      entrypoint: "transfer",
      value: [{ from_: holder, txs: [{ to_: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", token_id: tokenId, amount: "1" }] }],
    });
    const burn = (tokenId: string) => ({
      ...buy("applied"),
      target: TEZOS_CONTRACTS.collection,
      entrypoint: "burn",
      value: [{ from_: holder, token_id: tokenId, amount: "1" }],
    });
    for (const [group, state] of [
      [[send("4")], "confirmed"],
      [[burn("4")], "confirmed"],
      [[send("9")], "unrelated"],
      [[burn("9")], "unrelated"],
      [[{ ...burn("4"), status: "failed" }], "failed"],
    ] as const) {
      forgetListingReads();
      chain.group = [...group];
      expect((await (await post(String(ARTWORK), { hash: HASH })).json()).state).toBe(state);
    }
  });

  test("an offer made, withdrawn, returned or declined on it is confirmed (NFT3i); one on another artwork isn't", async () => {
    const offers = (entrypoint: string, value: unknown) => ({ ...buy("applied"), target: TEZOS_CONTRACTS.offers, entrypoint, value });
    for (const [group, state] of [
      [[offers("offer", { token_id: "4", expiry: "2026-12-07T12:00:00Z" })], "confirmed"],
      [[offers("offer", { token_id: "9", expiry: "2026-12-07T12:00:00Z" })], "unrelated"],
      [[offers("withdraw", "7")], "confirmed"],
      [[offers("withdraw", "8")], "unrelated"],
      [[offers("return_expired", ["8", "7"])], "confirmed"],
      [[offers("decline", ["99"])], "unrelated"],
      [[{ ...offers("withdraw", "7"), status: "backtracked" }], "failed"],
    ] as const) {
      forgetListingReads();
      chain.group = [...group];
      expect((await (await post(String(ARTWORK), { hash: HASH })).json()).state).toBe(state);
    }
  });

  test("a confirmed offer has its alert at once, and the page's copy of the artwork carries it", async () => {
    chain.group = [{ ...buy("applied"), target: TEZOS_CONTRACTS.offers, entrypoint: "offer", value: { token_id: "4", expiry: "2026-12-07T12:00:00Z" } }];
    chain.offers = [{ id: 7, maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amountMutez: 3_000_000, expiry: "2027-01-01T00:00:00Z" }];
    const { item } = await (await post(String(ARTWORK), { hash: HASH })).json();
    expect(item.token.facts).toMatchObject({ offers: [{ id: 7, amountMutez: 3_000_000 }], offersRoyalty: 1000 });
    for (const task of later.splice(0)) await task();
    expect((memory.collections.admin_alerts ?? []).map((doc) => doc.key)).toEqual([offerRecordKey(7)]);
  });

  test("a holder accepting an offer is confirmed by the call and the transfer inside it", async () => {
    const holder = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    chain.group = [
      { ...buy("applied"), sender: holder, target: TEZOS_CONTRACTS.collection, entrypoint: "update_operators", value: [] },
      { ...buy("applied"), sender: holder, target: TEZOS_CONTRACTS.offers, entrypoint: "accept", value: "7" },
      { ...buy("applied"), sender: TEZOS_CONTRACTS.offers, target: TEZOS_CONTRACTS.collection, entrypoint: "transfer", value: [{ from_: holder, txs: [{ to_: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", token_id: "4", amount: "1" }] }] },
    ];
    expect((await (await post(String(ARTWORK), { hash: HASH })).json()).state).toBe("confirmed");
  });

  test("an offer made on objkt, accepted here: confirmed by the transfer inside it, and the offer leaves the card", async () => {
    const holder = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    const maker = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
    const kept = { id: 119, maker, amountMutez: 5_000_000, currency: "oXTZ", expiry: null, royalty: 1000, fee: 500 };
    resetMemoryDb({ media: [minted(ARTWORK, { nft: { ...minted(ARTWORK).nft, marketOffers: [kept] } })], nft_chain: [] });
    chain.group = [
      { ...buy("applied"), sender: holder, target: TEZOS_CONTRACTS.collection, entrypoint: "update_operators", value: [] },
      { ...buy("applied"), sender: holder, target: TEZOS_CONTRACTS.objktMarketplace, entrypoint: "fulfill_offer", value: { offer_id: "119", token_id: "4", condition_extra: null } },
      { ...buy("applied"), sender: TEZOS_CONTRACTS.objktMarketplace, target: TEZOS_CONTRACTS.collection, entrypoint: "transfer", value: [{ from_: holder, txs: [{ to_: maker, token_id: "4", amount: "1" }] }] },
    ];
    const body = await (await post(String(ARTWORK), { hash: HASH })).json();
    expect(body).toMatchObject({ state: "confirmed", item: { token: { marketOffers: [] } } });
    expect(stored().marketOffers).toEqual([]);
  });

  test("a collector's listing bought on objkt is confirmed by the transfer inside it, and the card's resale follows", async () => {
    const seller = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    const buyer = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
    resetMemoryDb({ media: [minted(ARTWORK, { nft: { ...minted(ARTWORK).nft, resale: { lowestMutez: 3_000_000, listings: 1, editions: 2 } } })] });
    chain.group = [
      { ...buy("applied"), sender: buyer, target: TEZOS_CONTRACTS.objktMarketplace, entrypoint: "fulfill_ask", value: { ask_id: "12", amount: "1" } },
      { ...buy("applied"), sender: TEZOS_CONTRACTS.objktMarketplace, target: TEZOS_CONTRACTS.collection, entrypoint: "transfer", value: [{ from_: seller, txs: [{ to_: buyer, token_id: "4", amount: "1" }] }] },
    ];
    // objkt's index still shows 2 copies; the marketplace already holds 1.
    chain.listings = [{ seller, priceMutez: 3_000_000, editions: 2, marketplace: "objktcom", ask: 12 }];
    chain.asks.set("12", { token: { address: TEZOS_CONTRACTS.collection, token_id: "4" }, amount: "3000000", editions: "1", creator: seller, currency: { tez: {} }, shares: { [TEZOS_CONTRACTS.payout]: "1000" }, condition: null, start_time: null, expiry_time: null });
    const body = await (await post(String(ARTWORK), { hash: HASH })).json();
    expect(body.state).toBe("confirmed");
    expect(stored().resale).toEqual({
      lowestMutez: 3_000_000,
      listings: 1,
      editions: 1,
      offers: [{ seller, priceMutez: 3_000_000, editions: 1, marketplace: "objktcom", ask: 12 }],
    });
    expect(revalidated).toContain("/(site)/nft:layout");

    // Bought out: the listing is gone, and so is the card's resale. Nothing else the page compares changed, so the
    // artwork's read time moves on: the page keeps the copy read last, and this one must win (NFT2d Gate 2).
    forgetListingReads();
    chain.asks.clear();
    const before = body.item.token.readAt;
    const later = new Date(NOW.getTime() + 60_000);
    vi.setSystemTime(later);
    const out = await (await post(String(ARTWORK), { hash: HASH })).json();
    expect(stored().resale).toBeNull();
    expect((stored().chain as { readAt: string }).readAt).toBe(later.toISOString());
    expect(Date.parse(out.item.token.readAt)).toBeGreaterThan(Date.parse(before));
    expect(out.item.token.resale).toBeNull();
  });

  test("a purchase from the sale leaves the resale summary alone", async () => {
    chain.group = [buy("applied"), internal("applied")];
    chain.listings = [{ seller: "tz1x", priceMutez: 1, editions: 1, marketplace: "objktcom", ask: 3 }];
    await post(String(ARTWORK), { hash: HASH });
    expect(stored().resale).toBeUndefined();
  });
});
