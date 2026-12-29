import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { OpenOffer } from "@/lib/nft/offers";

// Collections → Offers: every offer still holding tez, by artwork, with who can accept it (NFT3i Gate 2).

const chain = vi.hoisted(() => ({
  offers: new Map<number, unknown[]>(),
  editions: new Map<number, unknown>(),
  royalties: new Map<number, number>(),
  sales: new Map<number, unknown>(),
  owned: new Map<string, number>(),
  wallets: [] as string[],
  /** What TzKT knows each token is called. */
  names: new Map<string, string>(),
  down: false,
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({ consumeFixedWindowRateLimit: async () => ({ limited: false, count: 1, resetAt: "" }) }));
vi.mock("@/lib/server/nft-chain", () => ({
  readTokenStates: async (ids: number[]) =>
    new Map(
      ids.map((id) => [
        id,
        {
          tokenId: id,
          edition: chain.editions.get(id) ?? null,
          sale: chain.sales.get(id) ?? null,
          commercialPriceMutez: null,
          salesPaused: false,
          offers: chain.offers.get(id) ?? [],
          offersRoyalty: chain.royalties.get(id) ?? null,
          readAt: "2026-12-24T10:00:00.000Z",
        },
      ])
    ),
}));
vi.mock("@/lib/server/tzkt", () => ({
  tzktAllOffers: async () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
    return chain.offers;
  },
  // Each artwork's edition and royalty, as the finder of objkt's offers reads them.
  tzktBigMapValues: async (_contract: string, map: string, keys: string[]) =>
    new Map(keys.map((key) => [key, map === "royalties" ? "1000" : { cap: "2", minted: "2", sold: "1", closed: false, mint_end: null, floor: "1000000", retired: false, history_count: "0", commercial_floor: null, commercial: false }])),
  tzktStorage: async () => ({ administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP" }),
  tzktWalletTokens: async (wallet: string) => {
    chain.wallets.push(wallet);
    return chain.owned;
  },
  tzktTokenFacts: async (_contract: string, ids: string[]) =>
    new Map(ids.flatMap((id) => (chain.names.has(id) ? [[id, { name: chain.names.get(id)!, symbol: null, decimals: 0 }]] : []))),
}));

// Offers made on objkt have their own tests (nft-market-offers.test.ts); here, those its marketplace holds.
const market = vi.hoisted(() => ({ calls: [] as unknown[], values: new Map<number, unknown>(), down: false }));
vi.mock("@/lib/server/tzkt-market", () => ({
  tzktMarketOfferCalls: async () => {
    if (market.down) throw new Error("TzKT did not answer: timeout");
    return { calls: market.calls, head: 1000 };
  },
  tzktMarketOffers: async (ids: number[]) => new Map(ids.flatMap((id) => (market.values.has(id) ? [[id, market.values.get(id)]] : []))),
  tzktWrappedFunds: async () => new Map(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => void later.push(task) }));

import { GET } from "@/app/api/admin/nft/offers/route";
import { keepOfferAlerts, offerRecordKey } from "@/lib/server/alerts/offers";
import { keptOfferedArtworks } from "@/lib/server/nft-offers";

const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const MUSE = new ObjectId();
const PHOTO = "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/nft/muse.jpg";
const offer = (id: number, amountMutez: number): OpenOffer => ({ id, maker: MAKER, amountMutez, expiry: "2027-01-01T00:00:00Z" });
const edition = (over: Record<string, unknown> = {}) => ({ cap: 2, minted: 2, sold: 1, closed: false, retired: false, mintEnd: null, commercial: false, ...over });
const read = async (query = "") => {
  const res = await GET(new Request(`http://localhost/api/admin/nft/offers${query}`));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  resetMemoryDb({
    media: [{ _id: MUSE, title: "Muse", type: "image", secureUrl: PHOTO, nft: { onchain: { contract: TEZOS_CONTRACTS.collection, tokenId: 4 } } }],
  });
  chain.offers = new Map();
  chain.editions = new Map();
  chain.royalties = new Map();
  chain.sales = new Map();
  later.length = 0;
  chain.owned = new Map();
  chain.wallets = [];
  chain.names = new Map();
  chain.down = false;
});

describe("GET /api/admin/nft/offers", () => {
  test("no offers is an empty list, asking nothing more of the chain", async () => {
    expect(await read(`?wallet=${ADMIN}`)).toEqual({ status: 200, body: { ok: true, artworks: [] } });
    expect(chain.wallets).toEqual([]);
  });

  test("offers made on objkt come with them, on artworks with none of his own contract's too; objkt's late, the kept ones", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { TEZOS_CONTRACTS } = await import("@/lib/nft/tezos-contracts");
    const value = {
      token: { address: TEZOS_CONTRACTS.collection, token_id: "4" },
      amount: "5000000",
      shares: { [TEZOS_CONTRACTS.payout]: "1000" },
      creator: MAKER,
      currency: { tez: {} },
      condition: null,
      target: null,
      referrers: {},
      expiry_time: null,
      platform_fee: "500",
    };
    market.calls = [{ id: 10, level: 900, key: "1", value }];
    market.values = new Map([[1, value]]);
    chain.editions = new Map([[4, edition()]]);
    const found = [{ id: 1, maker: MAKER, amountMutez: 5_000_000, currency: "XTZ", expiry: null, royalty: 1000, fee: 500 }];
    expect((await read(`?wallet=${ADMIN}`)).body.artworks).toMatchObject([{ tokenId: 4, title: "Muse", offers: [], marketOffers: found }]);
    market.down = true;
    expect((await read(`?wallet=${ADMIN}`)).body.artworks).toMatchObject([{ tokenId: 4, marketOffers: found }]);
    Object.assign(market, { calls: [], values: new Map(), down: false });
  });

  test("by artwork, the last offered on first, highest offer first, with who can hand a copy over", async () => {
    chain.offers = new Map([
      [4, [offer(1, 2_000_000), offer(3, 5_000_000)]],
      [2, [offer(9, 1_000_000)]],
    ]);
    chain.editions = new Map([[4, edition()], [2, edition({ cap: 1, sold: 1, commercial: true })]]);
    chain.royalties = new Map([[2, 1000]]);
    chain.owned = new Map([["2", 1]]);
    chain.names = new Map([["2", "Dune"]]); // not in the media library: named by its own metadata
    chain.sales = new Map([[4, { priceMutez: 2_500_000, maxPerWallet: 1, start: null, end: null, paused: false }]]);
    const { body } = await read(`?wallet=${ADMIN}`);
    expect(body.artworks).toEqual([
      {
        tokenId: 2,
        mediaId: null,
        title: "Dune",
        image: null,
        priceMutez: null,
        status: "sold-out",
        cap: 1,
        sold: 1,
        held: 0,
        owned: 1,
        royalty: 1000,
        commercial: true,
        offers: [offer(9, 1_000_000)],
        marketOffers: [],
        history: [],
      },
      {
        tokenId: 4,
        mediaId: String(MUSE),
        title: "Muse",
        image: PHOTO,
        priceMutez: 2_500_000,
        status: "available",
        cap: 2,
        sold: 1,
        held: 1,
        owned: 0,
        royalty: null,
        commercial: false,
        offers: [offer(3, 5_000_000), offer(1, 2_000_000)],
        marketOffers: [],
        history: [],
      },
    ]);
  });

  test("a wallet that isn't an address is refused; the chain not answering, or answering in part, is said", async () => {
    expect((await read("?wallet=x' or 1")).status).toBe(400);
    chain.offers = new Map([[4, [offer(1, 2_000_000)]]]);
    expect(await read()).toMatchObject({ status: 502, body: { error: "TzKT answered without an artwork's edition." } });
    chain.down = true;
    expect((await read()).status).toBe(502);
  });
});

describe("each offer's alert", () => {
  type Kept = { key: string; title: string; links: { href: string }[]; normalAt: Date | null; readAt: Date | null };
  const alerts = async () => (await memoryDb.collection("admin_alerts").find({}).toArray()) as unknown as Kept[];
  const run = async () => {
    for (const task of later.splice(0)) await task();
  };

  test("every open offer has one, once; the alert of one that ended is back to normal and read", async () => {
    chain.offers = new Map([[4, [offer(1, 2_000_000), offer(3, 5_000_000)]]]);
    chain.editions = new Map([[4, edition()]]);
    await read();
    await run();
    await read();
    await run();
    expect((await alerts()).map((doc) => doc.key).sort()).toEqual([offerRecordKey(1), offerRecordKey(3)]);
    expect((await alerts())[0]).toMatchObject({ severity: "warning", source: "contracts", state: "open", readAt: null });
    expect((await alerts())[0]!.links[0].href).toBe("/admin/nft?chain=tezos&focus=offers");

    // Offer 1 was withdrawn: the next read of the chain no longer has it.
    await new Promise((resolve) => setTimeout(resolve, 2));
    chain.offers = new Map([[4, [offer(3, 5_000_000)]]]);
    await read();
    await run();
    const [withdrawn, waiting] = (await alerts()).sort((a, b) => a.key.localeCompare(b.key));
    expect(withdrawn!.normalAt).toBeInstanceOf(Date);
    expect(withdrawn!.readAt).toBeInstanceOf(Date);
    expect(waiting).toMatchObject({ normalAt: null, readAt: null });
  });

  test("an artwork the site doesn't have goes by its own name, as in the watch's message; by its number only when it has none", async () => {
    chain.offers = new Map([
      [2, [offer(9, 1_000_000)]],
      [4, [offer(1, 2_000_000)]],
      [7, [offer(5, 3_000_000)]],
    ]);
    chain.editions = new Map([[2, edition()], [4, edition()], [7, edition()]]);
    chain.names = new Map([["2", "Dune"]]);
    const { body } = await read();
    expect(body.artworks.map((artwork: { title: string }) => artwork.title)).toEqual(["Dune", "Artwork #7", "Muse"]);
    await run();
    expect((await alerts()).map((doc) => doc.title).sort()).toEqual([
      "New offer: 1 XTZ for “Dune”",
      "New offer: 2 XTZ for “Muse”",
      "New offer: 3 XTZ for artwork #7",
    ]);
  });

  test("a partial list never closes the others", async () => {
    await keepOfferAlerts(memoryDb as never, [{ tokenId: 4, title: "Muse", offers: [offer(1, 2_000_000)] }], new Date());
    await keepOfferAlerts(memoryDb as never, [{ tokenId: 5, title: "Dune", offers: [offer(2, 2_000_000)] }], new Date());
    expect((await alerts()).map((doc) => doc.normalAt ?? null)).toEqual([null, null]);
  });
});

test("what the Collections page opens on comes from the site's own record, without the chain", async () => {
  const facts = {
    edition: { ...edition(), mintEnd: null, commercialFloorMutez: null, floorMutez: 1, historyCount: 0 },
    sale: null,
    commercialPriceMutez: null,
    salesPaused: false,
    offers: [offer(3, 5_000_000)],
    offersRoyalty: 1000,
  };
  resetMemoryDb({
    media: [
      { _id: MUSE, title: "Muse", type: "image", secureUrl: PHOTO, nft: { onchain: { contract: TEZOS_CONTRACTS.collection, tokenId: 4 }, chain: { readAt: "2026-12-24T10:00:00.000Z", facts } } },
      { _id: new ObjectId(), title: "Dune", nft: { onchain: { contract: TEZOS_CONTRACTS.collection, tokenId: 5 }, chain: { readAt: "2026-12-24T10:00:00.000Z", facts: { ...facts, offers: [] } } } },
    ],
    nft_chain: [],
  });
  chain.down = true;
  const kept = await keptOfferedArtworks(memoryDb as never);
  expect(kept).toHaveLength(1);
  expect(kept[0]).toMatchObject({ title: "Muse", image: PHOTO, priceMutez: null, status: "not-listed", held: 1, royalty: 1000, offers: [{ id: 3 }] });
});
