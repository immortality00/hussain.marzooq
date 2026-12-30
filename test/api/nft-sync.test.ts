import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// Gate 2 (2026-11-29): pausing all sales changed nothing on the public page. Every artwork minted here now keeps
// its chain facts, re-read for all of them at once, and the page works out what to show when it renders.

const { chain, revalidated } = vi.hoisted(() => ({
  chain: {
    // What TzKT answers for the sale contract's storage, one answer per read (the last repeats).
    paused: [false] as boolean[],
    bigmaps: new Map<string, unknown>(),
    indexed: [] as boolean[],
    holders: new Map<string, number>(),
    burned: new Map<string, number>(),
    // The offers still holding tez, by token id (NFT3i).
    offers: new Map<number, unknown[]>(),
    // objkt's valid resale listings by token id, or "fail" when objkt doesn't answer.
    listings: new Map<string, unknown[]>() as Map<string, unknown[]> | "fail",
  },
  revalidated: [] as string[],
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async () => ({ limited: false, count: 1, resetAt: "" }),
}));
vi.mock("@/lib/server/public-profile-links", () => ({ publicProfileSlugs: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => revalidated.push(path), revalidateTag: (tag: string) => revalidated.push(tag), unstable_cache: <T,>(read: T) => read }));
const refreshed = vi.hoisted(() => vi.fn(async () => false));
vi.mock("@/lib/server/nft-history-refresh", () => ({ refreshKeptHistories: refreshed }));
vi.mock("@/lib/server/tzkt", () => ({
  tzktStorage: async () => ({ paused: chain.paused.length > 1 ? chain.paused.shift() : chain.paused[0] }),
  tzktBigMapValues: async (_contract: string, map: string, keys: string[]) =>
    new Map(keys.flatMap((key) => (chain.bigmaps.has(`${map}:${key}`) ? [[key, chain.bigmaps.get(`${map}:${key}`)]] : []))),
  tzktTokenCounts: async (_contract: string, ids: string[]) =>
    new Map(ids.map((id) => [id, { holders: chain.holders.get(id) ?? 0, burned: chain.burned.get(id) ?? 0 }])),
  tzktOperationIndexed: async () => chain.indexed.shift() ?? true,
  tzktOffersFor: async () => chain.offers,
  tzktAllOffers: async () => chain.offers,
}));

vi.mock("@/lib/server/tzkt-market", () => ({
  tzktMarketOfferCalls: async () => ({ calls: [], head: 1000 }),
  tzktMarketOffers: async () => new Map(),
  tzktWrappedFunds: async () => new Map(),
}));
vi.mock("@/lib/server/objkt", () => ({
  objktActiveListings: async (ids: string[]) => {
    if (chain.listings === "fail") throw new Error("objkt did not answer: timeout");
    const listings = chain.listings;
    return new Map(ids.flatMap((id) => (listings.has(id) ? [[id, listings.get(id)]] : [])));
  },
}));

import { offerRecordKey } from "@/lib/server/alerts/offers";
import { syncMintedTokens, syncNftChainIfDue, waitForIndexed } from "@/lib/server/nft-sync";
import { POST as sync } from "@/app/api/admin/nft/tokens/sync/route";
import { getPublicNfts } from "@/lib/server/public-nfts";
import { memoryDb } from "@/test/support/memory-db";

const db = memoryDb as unknown as Db;

const NOW = new Date("2026-11-29T12:00:00Z");
const LISTED = new ObjectId();
const UNLISTED = new ObjectId();
const ELSEWHERE = new ObjectId();
// v4: a 1/1 not sold yet: its copy exists from registration, held by the collection.
const EDITION = { cap: "1", floor: "2000000", minted: "1", sold: "0", closed: false, retired: false, mint_end: null, commercial: false, history_count: "0", commercial_floor: null };
const SALE = { end: null, price: "5000000", start: "2026-11-29T10:00:00Z", paused: false, max_per_wallet: "1" };

const minted = (_id: ObjectId, tokenId: number, title: string) => ({
  _id,
  title,
  categories: ["nft"],
  isPublic: true,
  createdAt: new Date("2026-11-28T00:00:00Z"),
  mint: { royaltyPercent: 10, licenceVersion: "1.1" },
  nft: {
    currency: "XTZ",
    editionType: "1/1",
    status: "coming-soon",
    price: null,
    onchain: { network: "shadownet", contract: TEZOS_CONTRACTS.collection, tokenId, metadataUri: "ipfs://x" },
  },
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  chain.paused = [false];
  chain.indexed = [];
  chain.holders = new Map();
  chain.burned = new Map();
  chain.offers = new Map();
  chain.listings = new Map();
  chain.bigmaps = new Map<string, unknown>([
    ["editions:2", EDITION],
    ["editions:3", EDITION],
    ["sales:2", SALE],
  ]);
  revalidated.length = 0;
  resetMemoryDb({
    media: [
      minted(LISTED, 2, "Listed"),
      minted(UNLISTED, 3, "Unlisted"),
      {
        _id: ELSEWHERE,
        title: "Muse",
        categories: ["nft"],
        isPublic: true,
        createdAt: new Date("2026-11-01T00:00:00Z"),
        nft: { currency: "XTZ", editionType: "1/1", status: "available", price: 40, marketplaceUrl: "https://objkt.com/x" },
      },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

const doc = (id: ObjectId) => memory.collections.media.find((entry) => String(entry._id) === String(id))!;
const nftOf = (id: ObjectId) => doc(id).nft as Record<string, unknown>;
const shown = async (title: string) => (await getPublicNfts()).find((item) => item.title === title)!;

describe("syncMintedTokens", () => {
  test("keeps each minted artwork's chain facts and fields; an NFT available elsewhere is left alone", async () => {
    // Token 2 an edition of 10 with 3 sold to 2 wallets: TzKT counts the collection, holding 7, among 3 holders.
    chain.bigmaps.set("editions:2", { ...EDITION, cap: "10", minted: "10", sold: "3" });
    chain.holders = new Map([["2", 3], ["3", 1]]);
    expect(await syncMintedTokens(db)).toEqual({ checked: 2, changed: 2 });
    expect(nftOf(LISTED)).toMatchObject({
      status: "available",
      price: 5,
      editionsRemaining: 7,
      chain: { state: "available", sold: 3, closed: false, holders: 2, facts: { salesPaused: false } },
    });
    // The unsold 1/1: only the collection holds it, so no collector does.
    expect(nftOf(UNLISTED)).toMatchObject({ chain: { holders: 0, sold: 0 } });
    expect(await shown("Listed")).toMatchObject({ token: { holders: 2, priceMutez: 5_000_000, collectHere: false } });
    expect(nftOf(UNLISTED)).toMatchObject({ status: "coming-soon", price: null, chain: { state: "not-listed" } });
    expect(nftOf(ELSEWHERE)).toEqual(expect.objectContaining({ status: "available", price: 40 }));
    // Nothing changed on-chain: nothing is written.
    expect(await syncMintedTokens(db)).toEqual({ checked: 2, changed: 0 });
  });

  test("pausing all sales: waits for TzKT to show it, then every listing reads Paused with no price", async () => {
    await syncMintedTokens(db);
    vi.useRealTimers();
    chain.paused = [false, true];
    const sent = syncMintedTokens(db, { expectSalesPaused: true });
    expect(await sent).toEqual({ checked: 2, changed: 2 });
    expect(nftOf(LISTED)).toMatchObject({ status: "coming-soon", price: null, chain: { state: "paused", facts: { salesPaused: true } } });
    expect(nftOf(UNLISTED)).toMatchObject({ chain: { state: "not-listed" } });
  });

  test("a token of an earlier or a test collection never borrows this one's price, copies or Buy button", async () => {
    await syncMintedTokens(db);
    expect(await shown("Listed")).toMatchObject({ nft: { status: "available", price: 5 } });
    // The same token number and stored chain facts, registered on another contract.
    const stored = nftOf(LISTED);
    stored.onchain = { ...(stored.onchain as object), contract: "KT19Dsj3JFbFcAujxgmLSiTuT2TxH7WHqyJx" };
    Object.assign(stored, { status: "sold", price: null });
    expect(await shown("Listed")).toMatchObject({ token: null, nft: { status: "sold", price: null } });
  });

  test("a read without a registered token's edition is a partial answer: that item is left as it was", async () => {
    chain.bigmaps.delete("editions:3");
    expect(await syncMintedTokens(db)).toEqual({ checked: 2, changed: 1 });
    expect(nftOf(UNLISTED).chain).toBeUndefined();
  });

  test("collectors' resale listings: the cheapest is kept for the card; objkt not answering keeps what was there", async () => {
    const seller = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    chain.listings = new Map([
      [
        "2",
        [
          { seller, priceMutez: 9_000_000, editions: 1, marketplace: "objktcom" },
          { seller, priceMutez: 7_000_000, editions: 2, marketplace: "objktcom" },
        ],
      ],
    ]);
    await syncMintedTokens(db);
    const kept = {
      lowestMutez: 7_000_000,
      listings: 2,
      editions: 3,
      offers: [
        { seller, priceMutez: 7_000_000, editions: 2, marketplace: "objktcom" },
        { seller, priceMutez: 9_000_000, editions: 1, marketplace: "objktcom" },
      ],
    };
    expect(nftOf(LISTED).resale).toEqual(kept);
    // The page has the cheapest listings at once, for the card's and the window's Buy.
    expect(await shown("Listed")).toMatchObject({ token: { resale: kept } });
    chain.listings = "fail";
    expect(await syncMintedTokens(db)).toEqual({ checked: 2, changed: 0 });
    expect(nftOf(LISTED).resale).toEqual(kept);
    // The listing is bought: only the listings changed, and they move the artwork's read time on.
    chain.listings = new Map();
    const later = new Date(NOW.getTime() + 60_000);
    vi.setSystemTime(later);
    await syncMintedTokens(db);
    expect(nftOf(LISTED).resale).toBeNull();
    expect(nftOf(LISTED).chain).toMatchObject({ readAt: later.toISOString() });
  });

  test("a listing objkt's index still shows after it was bought is left out: the marketplace's own record decides", async () => {
    const seller = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    const ask = { token: { address: TEZOS_CONTRACTS.collection, token_id: "2" }, amount: "4000000", editions: "1", creator: seller, currency: { tez: {} }, shares: { [TEZOS_CONTRACTS.payout]: "1000" }, condition: null, start_time: null, expiry_time: null };
    chain.listings = new Map([["2", [{ seller, priceMutez: 4_000_000, editions: 1, marketplace: "objktcom", ask: 293 }]]]);
    chain.bigmaps.set("asks:293", ask);
    await syncMintedTokens(db);
    expect(nftOf(LISTED).resale).toMatchObject({ lowestMutez: 4_000_000, offers: [{ ask: 293 }] });
    // Bought: the marketplace no longer holds the ask, while objkt's index still lists it.
    chain.bigmaps.delete("asks:293");
    await syncMintedTokens(db);
    expect(nftOf(LISTED).resale).toBeNull();
  });

  test("TzKT not answering fails the sync instead of guessing", async () => {
    chain.bigmaps = new Map();
    const failing = vi.spyOn(await import("@/lib/server/tzkt"), "tzktBigMapValues").mockRejectedValue(new Error("TzKT did not answer: timeout"));
    await expect(syncMintedTokens(db)).rejects.toThrow("TzKT did not answer");
    failing.mockRestore();
  });
});

describe("the public page works the status out when it renders", () => {
  test("all sales paused: the listing shows Paused and no price; the NFT available elsewhere keeps its own", async () => {
    await syncMintedTokens(db);
    expect(await shown("Listed")).toMatchObject({ nft: { status: "available", price: 5 }, token: { state: "available" } });
    chain.paused = [true];
    await syncMintedTokens(db);
    expect(await shown("Listed")).toMatchObject({ nft: { status: "coming-soon", price: null }, token: { state: "paused" } });
    expect(await shown("Muse")).toMatchObject({ nft: { status: "available", price: 40 }, token: null });
  });

  test("a listing that starts later turns available by itself once its start has passed", async () => {
    chain.bigmaps.set("sales:2", { ...SALE, start: "2026-11-29T13:00:00Z" });
    await syncMintedTokens(db);
    expect(await shown("Listed")).toMatchObject({ nft: { status: "coming-soon", price: 5 }, token: { state: "scheduled" } });
    vi.setSystemTime(new Date("2026-11-29T13:00:01Z"));
    expect(await shown("Listed")).toMatchObject({ nft: { status: "available", price: 5 }, token: { state: "available" } });
  });
});

describe("POST /api/admin/nft/tokens/sync", () => {
  const post = (body: unknown) => sync(new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) }));

  test("refreshes the NFT page and every artwork page under it, only when something shown changed", async () => {
    const first = await (await post({ salesPaused: false })).json();
    expect(first).toEqual({ ok: true, checked: 2, changed: 2 });
    expect(revalidated).toEqual(["/(site)/nft", "/(play)/nft", "/play"]);
    expect(await (await post({})).json()).toEqual({ ok: true, checked: 2, changed: 0 });
    expect(revalidated).toEqual(["/(site)/nft", "/(play)/nft", "/play"]);
  });
});

describe("the background sync", () => {
  test("keeps each artwork's offers with its facts, and an alert for every open one", async () => {
    const offer = { id: 5, maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", amountMutez: 3_000_000, expiry: "2027-01-01T00:00:00Z" };
    chain.offers = new Map([[2, [offer]]]);
    await syncNftChainIfDue();
    const listed = memory.collections.media!.find((doc) => doc.title === "Listed") as { nft: { chain: { facts: { offers: unknown[] } } } };
    expect(listed.nft.chain.facts.offers).toEqual([offer]);
    expect(memory.collections.admin_alerts).toMatchObject([{ key: offerRecordKey(5), source: "contracts", severity: "warning", readAt: null }]);
    expect(refreshed).toHaveBeenCalled();
    expect(revalidated).toContain("/(site)/nft");
    // Every 5 minutes at most: a second call in between reads nothing.
    await syncNftChainIfDue();
    expect(refreshed).toHaveBeenCalledTimes(1);
  });
});

describe("waitForIndexed", () => {
  test("waits until TzKT shows the operation, and gives up after its tries", async () => {
    vi.useRealTimers();
    chain.indexed = [false, false, true];
    expect(await waitForIndexed("ooHash", 5, 0)).toBe(true);
    chain.indexed = [false, false, false];
    expect(await waitForIndexed("ooHash", 3, 0)).toBe(false);
  });
});
