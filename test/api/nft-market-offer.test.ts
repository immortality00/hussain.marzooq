import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";
import { MAKER, makeOffer, newMarketChain, offerValue, oXTZ, type MarketChain } from "@/test/support/market-chain";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// An offer made on objkt, read from the chain just before a holder accepts it here (NFT3k): public, so every refusal.

const { box, limits, revalidated } = vi.hoisted(() => ({ box: { chain: null as unknown }, limits: new Set<string>(), revalidated: [] as string[] }));
const chain = () => box.chain as MarketChain;
const EDITION = { cap: "5", minted: "5", sold: "2", closed: false, mint_end: null, floor: "1000000", retired: false, history_count: "0", commercial_floor: null, commercial: false };

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => void task() }));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: (path: string, type?: string) => void revalidated.push(`${path}:${type ?? ""}`),
  unstable_cache: <T,>(read: T) => read,
}));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({ consumeFixedWindowRateLimit: async ({ bucket }: { bucket: string }) => ({ limited: limits.has(bucket) }) }));
vi.mock("@/lib/server/tzkt-market", async () => (await import("@/test/support/market-chain")).marketReads(() => box.chain as MarketChain));
vi.mock("@/lib/server/tzkt", () => ({
  tzktBigMapValues: async (_contract: string, map: string, keys: string[]) => new Map(keys.map((key) => [key, map === "royalties" ? "1000" : EDITION])),
}));

import { POST } from "@/app/api/nft/[id]/market-offer/route";

const NOW = new Date("2026-12-29T12:00:00Z");
const ARTWORK = new ObjectId();
const HIDDEN = new ObjectId();
const ELSEWHERE = new ObjectId();
const NO_ROYALTY = new ObjectId();
const KEPT_EDITION = { cap: 5, minted: 5, sold: 5, closed: false, mintEnd: null, floorMutez: 1_000_000, retired: false, historyCount: 0, commercialFloorMutez: null, commercial: false };
const KEPT = { id: 119, maker: MAKER, amountMutez: 5_000_000, currency: "oXTZ", expiry: null, royalty: 1000, fee: 500 };

const minted = (_id: ObjectId, over: Record<string, unknown> = {}) => ({
  _id,
  title: "Muse",
  categories: ["nft"],
  isPublic: true,
  mint: { royaltyPercent: 10 },
  nft: {
    currency: "XTZ",
    editionType: "limited",
    onchain: { network: TEZOS_CONTRACTS.network, contract: TEZOS_CONTRACTS.collection, tokenId: 4, metadataUri: "ipfs://x" },
    status: "sold",
    chain: { state: "sold-out", sold: 5, readAt: "2026-12-29T11:00:00.000Z", facts: { edition: KEPT_EDITION, sale: null, commercialPriceMutez: null, salesPaused: false } },
    marketOffers: [KEPT],
  },
  ...over,
});
const post = async (id: string, body: unknown = { offer: 119 }, headers: Record<string, string> = {}) => {
  const answer = await POST(
    new Request("http://localhost:3200/api/nft/x/market-offer", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { host: "localhost:3200", "content-type": "application/json", ...headers },
    }),
    { params: Promise.resolve({ id }) }
  );
  return { status: answer.status, body: await answer.json() };
};

beforeEach(() => {
  vi.stubEnv("NFT_TEST_MINTING", "1");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
  box.chain = newMarketChain();
  makeOffer(chain(), 119, offerValue(5, oXTZ));
  chain().funds = new Map([[MAKER, 5_000_000]]);
  limits.clear();
  revalidated.length = 0;
  resetMemoryDb({
    media: [
      minted(ARTWORK),
      minted(HIDDEN, { isPublic: false }),
      minted(NO_ROYALTY, { mint: {} }),
      { _id: ELSEWHERE, title: "Elsewhere", categories: ["nft"], isPublic: true, nft: { currency: "XTZ", editionType: "1/1" } },
    ],
    nft_chain: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("refused before the chain is asked", () => {
  test("another site, a malformed id, body or offer number", async () => {
    chain().down = true;
    expect((await post(String(ARTWORK), { offer: 119 }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post("not-an-id")).status).toBe(400);
    for (const body of ["not json", [119], JSON.stringify({ offer: 1, pad: "x".repeat(2_000) })]) expect((await post(String(ARTWORK), body)).status).toBe(400);
    for (const offer of [undefined, null, "", "-1", 1.5, "1e3", "12a", "9".repeat(16), { $gt: 0 }, ["119"]]) expect((await post(String(ARTWORK), { offer })).status).toBe(400);
  });

  test("where minting isn't open; over a limit; an artwork not sold here", async () => {
    chain().down = true;
    vi.stubEnv("NFT_TEST_MINTING", "");
    expect(await post(String(ARTWORK))).toEqual({ status: 404, body: { ok: false, error: "This artwork isn't sold here." } });
    vi.stubEnv("NFT_TEST_MINTING", "1");
    for (const bucket of ["nft-market-offer", "nft-market-offer-site"]) {
      limits.add(bucket);
      expect((await post(String(ARTWORK))).status).toBe(429);
      limits.clear();
    }
    for (const id of [HIDDEN, ELSEWHERE, NO_ROYALTY, new ObjectId()]) expect((await post(String(id))).status).toBe(404);
  });
});

describe("the offer, as the chain holds it", () => {
  test("open, with its money there: its terms", async () => {
    expect(await post(String(ARTWORK), { offer: "119" })).toEqual({ status: 200, body: { ok: true, offer: KEPT } });
  });

  test("ended: said in words, with the artwork brought up to date and the page refreshed", async () => {
    chain().open.clear();
    const { status, body } = await post(String(ARTWORK));
    expect(status).toBe(409);
    expect(body).toMatchObject({ ok: false, error: "This offer has already ended.", item: { id: String(ARTWORK), token: { marketOffers: [] } } });
    // Newer than the page's copy, so the page takes this one (newerItem).
    expect(body.item.token.readAt).toBe(NOW.toISOString());
    expect(memory.collections.media.find((doc) => String(doc._id) === String(ARTWORK))!.nft).toMatchObject({ marketOffers: [] });
    expect(revalidated).toContain("/(site)/nft:layout");
  });

  test("another artwork's, or its maker's oXTZ gone: refused; the chain not answering is a plain 502", async () => {
    makeOffer(chain(), 7, offerValue(5, { token: { address: TEZOS_CONTRACTS.collection, token_id: "9" } }));
    expect(await post(String(ARTWORK), { offer: 7 })).toMatchObject({ status: 409, body: { error: "This offer is for another artwork." } });
    chain().funds = new Map();
    expect(await post(String(ARTWORK))).toMatchObject({ status: 409, body: { error: "The wallet that made this offer no longer has the oXTZ for it." } });
    chain().down = true;
    expect(await post(String(ARTWORK))).toEqual({ status: 502, body: { ok: false, error: "The chain can't be read right now. Try again shortly." } });
  });
});
