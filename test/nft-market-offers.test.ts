import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { fromRoot, readSource, relativePath, sourceFiles } from "@/test/support/source-files";
import { MAKER, makeOffer, newMarketChain, offerValue, oXTZ, type MarketChain } from "@/test/support/market-chain";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// Finding the offers collectors make on objkt and keeping them with their artworks (NFT3k).

const box = vi.hoisted(() => ({ chain: null as unknown }));
const chain = () => box.chain as MarketChain;
const EDITION = { cap: "5", minted: "5", sold: "2", closed: false, mint_end: null, floor: "1000000", retired: false, history_count: "0", commercial_floor: null, commercial: false };
const editions = vi.hoisted(() => new Map<string, unknown>());

vi.mock("@/lib/server/tzkt-market", async () => (await import("@/test/support/market-chain")).marketReads(() => box.chain as MarketChain));
vi.mock("@/lib/server/tzkt", () => ({
  tzktBigMapValues: async (_contract: string, map: string, keys: string[]) =>
    new Map(keys.flatMap((key) => (map === "royalties" ? [[key, "1000"]] : editions.has(key) ? [[key, editions.get(key)]] : []))),
}));

import { readMarketOffer, readMarketOffers } from "@/lib/server/nft-market-offers";
import { forgetMarketSync, keptMarketRead, syncMarketOffers, syncMarketOffersIfDue } from "@/lib/server/nft-market-sync";

const db = memoryDb as unknown as Db;
const NOW = new Date("2026-12-29T12:00:00Z");
const READ_AT = "2026-12-29T11:00:00.000Z";
const artwork = (tokenId: number) => ({
  _id: `art-${tokenId}`,
  title: `Art ${tokenId}`,
  categories: ["nft"],
  nft: { onchain: { network: TEZOS_CONTRACTS.network, contract: TEZOS_CONTRACTS.collection, tokenId }, chain: { readAt: READ_AT, facts: { edition: { floorMutez: 1_000_000 } } } },
});
const item = (tokenId = 4) => memory.collections.media.find((doc) => doc._id === `art-${tokenId}`)!.nft as { marketOffers?: { id: number }[]; chain: { readAt: string } };
const shown = async () => [...(await readMarketOffers(db, NOW)).byToken].map(([token, offers]) => [token, offers.map((offer) => offer.id)]);

beforeEach(() => {
  box.chain = newMarketChain();
  editions.clear();
  for (const id of ["4", "5"]) editions.set(id, EDITION);
  forgetMarketSync();
  resetMemoryDb({ media: [artwork(4), artwork(5)], nft_chain: [] });
});

describe("finding them", () => {
  test("from the collection's deployment, then only what came after; other collections' are passed over", async () => {
    makeOffer(chain(), 1, offerValue(9, { token: { address: "KT1Other", token_id: "4" } }));
    makeOffer(chain(), 2, offerValue(3));
    expect(await shown()).toEqual([[4, [2]]]);
    makeOffer(chain(), 3, offerValue(5, { token: { address: TEZOS_CONTRACTS.collection, token_id: "5" } }));
    expect(await shown()).toEqual([[4, [2]], [5, [3]]]);
    expect(chain().asked).toEqual([{ since: TEZOS_CONTRACTS.since }, { after: 20 }]);
  });

  test("only once final: one block too new waits, and is found on the next look", async () => {
    makeOffer(chain(), 2, offerValue(3), 999);
    expect(await shown()).toEqual([]);
    chain().head = 1002;
    expect(await shown()).toEqual([[4, [2]]]);
  });

  test("one accepted or cancelled on objkt is gone; the chain not answering says so and loses nothing", async () => {
    makeOffer(chain(), 2, offerValue(3));
    makeOffer(chain(), 3, offerValue(4));
    await shown();
    chain().down = true;
    await expect(readMarketOffers(db, NOW)).rejects.toThrow("TzKT");
    chain().down = false;
    chain().open.delete(2);
    expect(await shown()).toEqual([[4, [3]]]);
  });

  test("in oXTZ, only while its maker's wallet can pay; it comes back once it can", async () => {
    makeOffer(chain(), 2, offerValue(5, oXTZ));
    chain().funds = new Map([[MAKER, 4_999_999]]);
    expect(await shown()).toEqual([]);
    chain().funds = new Map([[MAKER, 5_000_000]]);
    expect(await shown()).toEqual([[4, [2]]]);
  });

  test("left out: under the artwork's lowest price, expired, no royalty, a retired artwork; still counted as open", async () => {
    makeOffer(chain(), 2, offerValue(0.9));
    makeOffer(chain(), 3, offerValue(5, { expiry_time: "2026-12-29T11:59:59Z" }));
    makeOffer(chain(), 4, offerValue(5, { shares: {} }));
    makeOffer(chain(), 5, offerValue(5, { token: { address: TEZOS_CONTRACTS.collection, token_id: "5" } }));
    editions.set("5", { ...EDITION, retired: true });
    const read = await readMarketOffers(db, NOW);
    expect([...read.byToken]).toEqual([]);
    expect(read.open).toEqual([2, 3, 4, 5]);
  });

  test("one for any artwork of the collection is told apart, at the lowest price of them all or more", async () => {
    const any = { token: { address: TEZOS_CONTRACTS.collection, token_id: null } };
    makeOffer(chain(), 2, offerValue(1, any));
    makeOffer(chain(), 3, offerValue(0.5, any));
    const read = await readMarketOffers(db, NOW);
    expect(read.byToken.size).toBe(0);
    expect(read.anyArtwork.map((offer) => offer.id)).toEqual([2]);
  });
});

describe("keeping them with the artworks", () => {
  test("a change is kept and moves the artwork's read time on; no change writes nothing", async () => {
    makeOffer(chain(), 2, offerValue(3));
    expect((await syncMarketOffers(db, NOW)).changed).toBe(true);
    expect(item()).toMatchObject({ marketOffers: [{ id: 2, amountMutez: 3_000_000, currency: "XTZ", royalty: 1000, fee: 500 }], chain: { readAt: NOW.toISOString() } });
    expect(item(5)).toMatchObject({ chain: { readAt: READ_AT } });
    expect((await syncMarketOffers(db, new Date("2026-12-29T13:00:00Z"))).changed).toBe(false);
    expect(item().chain.readAt).toBe(NOW.toISOString());
    expect([...(await keptMarketRead(db)).keys()]).toEqual([4]);
    chain().open.clear();
    expect((await syncMarketOffers(db, NOW)).changed).toBe(true);
    expect(item().marketOffers).toEqual([]);
  });

  test("a window opening asks at most once a minute", async () => {
    expect(await syncMarketOffersIfDue(db)).not.toBeNull();
    expect(await syncMarketOffersIfDue(db)).toBeNull();
  });
});

describe("their alerts", () => {
  test("whatever finds them keeps their alerts (Gate 2: a page found two first, and neither had one)", () => {
    const files = ["app", "lib"]
      .flatMap((dir) => sourceFiles(fromRoot(dir), /\.tsx?$/))
      .filter((file) => !file.endsWith("nft-market-sync.ts") && /\bsyncMarketOffers(IfDue)?\(/.test(readSource(file)));
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const file of files) expect(readSource(file), relativePath(file)).toContain("keepMarketOfferAlerts(");
  });
});

describe("one offer, just before it is accepted", () => {
  const terms = { tokenId: 4, royaltyBps: 1000, floorMutez: 1_000_000 };

  test("as the marketplace holds it now, or why not", async () => {
    makeOffer(chain(), 119, offerValue(5, oXTZ));
    chain().funds = new Map([[MAKER, 5_000_000]]);
    expect(await readMarketOffer(119, terms, NOW)).toMatchObject({ state: "ok", offer: { id: 119, amountMutez: 5_000_000, currency: "oXTZ" } });
    chain().funds = new Map();
    expect(await readMarketOffer(119, terms, NOW)).toEqual({ state: "refused", reason: "The wallet that made this offer no longer has the oXTZ for it." });
    expect(await readMarketOffer(119, { ...terms, tokenId: 5 }, NOW)).toEqual({ state: "refused", reason: "This offer is for another artwork." });
    chain().open.clear();
    expect(await readMarketOffer(119, terms, NOW)).toEqual({ state: "refused", reason: "This offer has already ended." });
    chain().down = true;
    await expect(readMarketOffer(119, terms, NOW)).rejects.toThrow("TzKT");
  });
});
