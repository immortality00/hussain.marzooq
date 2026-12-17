import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The NFT window reads a collector's listing here just before buying it through objkt's marketplace (NFT3h): every
// fact from the marketplace's own big map and the seller's balance on TzKT, never from the browser or objkt's index.

const { chain, limits, revalidated } = vi.hoisted(() => ({
  chain: {
    asks: new Map<string, unknown>(),
    held: new Map<string, number>(),
    down: false,
    asked: [] as string[],
    /** The listings objkt's index shows for the artwork (it can trail the marketplace). */
    listings: [] as unknown[],
  },
  limits: new Set<string>(),
  revalidated: [] as string[],
}));

vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async ({ bucket }: { bucket: string }) => ({ limited: limits.has(bucket), count: 1, resetAt: "" }),
}));
vi.mock("@/lib/server/public-profile-links", () => ({ publicProfileSlugs: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: (path: string, type?: string) => revalidated.push(`${path}:${type ?? ""}`) }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/server/objkt", () => ({ objktActiveListings: async (ids: string[]) => new Map(ids.map((id) => [id, chain.listings])) }));
vi.mock("@/lib/server/tzkt", () => {
  const up = () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
  };
  return {
    tzktBigMapValue: async (contract: string, map: string, key: string) => {
      up();
      chain.asked.push(`${contract}:${map}:${key}`);
      return chain.asks.get(key) ?? null;
    },
    tzktWalletTokens: async () => (up(), chain.held),
    // The marketplace's asks it still holds: a sold-out or retracted ask is no longer active.
    tzktBigMapValues: async (_contract: string, _map: string, keys: string[]) =>
      new Map(keys.flatMap((key) => (chain.asks.has(key) ? [[key, chain.asks.get(key)]] : []))),
  };
});

import { POST } from "@/app/api/nft/[id]/resale/route";
import { memory } from "@/test/support/memory-db";

const NOW = new Date("2026-12-14T12:00:00Z");
const ARTWORK = new ObjectId();
const HIDDEN = new ObjectId();
const ELSEWHERE = new ObjectId();
const NO_ROYALTY = new ObjectId();
const SELLER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const VALUE = {
  token: { address: TEZOS_CONTRACTS.collection, token_id: "6" },
  amount: "2500000",
  shares: { [TEZOS_CONTRACTS.payout]: "1000" },
  creator: SELLER,
  currency: { tez: {} },
  editions: "3",
  condition: null,
  start_time: null,
  expiry_time: null,
  platform_fee: "500",
  referral_bonus: "500",
};

const minted = (_id: ObjectId, over: Record<string, unknown> = {}) => ({
  _id,
  title: "Edition",
  categories: ["nft"],
  isPublic: true,
  mint: { royaltyPercent: 10 },
  nft: { currency: "XTZ", editionType: "limited", onchain: { network: "shadownet", contract: TEZOS_CONTRACTS.collection, tokenId: 6, metadataUri: "ipfs://x" } },
  ...over,
});

const post = (id: string, body: unknown = { ask: 289 }, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3200/api/nft/x/resale", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { host: "localhost:3200", "content-type": "application/json", ...headers },
    }),
    { params: Promise.resolve({ id }) }
  );
const reply = async (response: Response | Promise<Response>) => {
  const answer = await response;
  return { status: answer.status, body: await answer.json() };
};

beforeEach(() => {
  vi.stubEnv("NFT_TEST_MINTING", "1");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  chain.asks = new Map([["289", VALUE]]);
  chain.held = new Map([["6", 10]]);
  chain.down = false;
  chain.asked = [];
  chain.listings = [];
  limits.clear();
  revalidated.length = 0;
  resetMemoryDb({
    media: [
      minted(ARTWORK),
      minted(HIDDEN, { isPublic: false }),
      minted(NO_ROYALTY, { mint: {} }),
      { _id: ELSEWHERE, title: "Muse", categories: ["nft"], isPublic: true, nft: { currency: "XTZ", editionType: "1/1", status: "available", price: 40 } },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("refusals before anything is read", () => {
  test("another site, a malformed id, body or listing", async () => {
    expect((await post(String(ARTWORK), { ask: 289 }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post("not-an-id")).status).toBe(400);
    expect((await post(String(ARTWORK), "not json")).status).toBe(400);
    expect((await post(String(ARTWORK), [289])).status).toBe(400);
    for (const ask of [undefined, "", "-1", 1.5, "1e3", "12a", "9".repeat(16), { $gt: 0 }, "A".repeat(5_000)]) {
      expect((await post(String(ARTWORK), { ask })).status).toBe(400);
    }
    expect((await post(String(ARTWORK), JSON.stringify({ ask: 1, pad: "x".repeat(2_000) }))).status).toBe(400);
    expect(chain.asked).toEqual([]);
  });

  test("nothing is bought where minting isn't open (hussain.art while the contracts are on a test network)", async () => {
    vi.stubEnv("NFT_TEST_MINTING", "");
    expect(await reply(post(String(ARTWORK)))).toEqual({ status: 404, body: { ok: false, error: "This artwork isn't sold here." } });
    expect(chain.asked).toEqual([]);
  });

  test("limited per visitor and for the whole site", async () => {
    limits.add("nft-resale");
    expect((await post(String(ARTWORK))).status).toBe(429);
    limits.clear();
    limits.add("nft-resale-site");
    expect((await post(String(ARTWORK))).status).toBe(429);
    expect(chain.asked).toEqual([]);
  });

  test("only a public NFT minted here with its royalty known", async () => {
    for (const id of [HIDDEN, ELSEWHERE, NO_ROYALTY, new ObjectId()]) expect((await post(String(id))).status).toBe(404);
    expect(chain.asked).toEqual([]);
  });
});

describe("the listing, as the chain holds it", () => {
  test("read from objkt's marketplace: the price per copy and the copies the seller can sell", async () => {
    expect(await reply(post(String(ARTWORK), { ask: "289" }))).toEqual({
      status: 200,
      body: { ok: true, ask: { id: 289, tokenId: 6, seller: SELLER, priceMutez: 2_500_000, editions: 3 } },
    });
    expect(chain.asked).toEqual([`${TEZOS_CONTRACTS.objktMarketplace}:asks:289`]);
  });

  test("the copies stay within what the seller still holds", async () => {
    chain.held = new Map([["6", 2]]);
    expect((await reply(post(String(ARTWORK)))).body.ask.editions).toBe(2);
    chain.held = new Map([["7", 4]]);
    expect(await reply(post(String(ARTWORK)))).toMatchObject({ status: 409, body: { ok: false, error: "The seller no longer holds it." } });
  });

  test("refused in words: gone, another artwork, no royalty, expired", async () => {
    const refusal = async (value: unknown) => {
      chain.asks = new Map(value === null ? [] : [["289", value]]);
      return (await reply(post(String(ARTWORK)))).body.error;
    };
    expect(await refusal(null)).toBe("This listing has sold or been taken down.");
    expect(await refusal({ ...VALUE, token: { address: TEZOS_CONTRACTS.collection, token_id: "7" } })).toBe("This listing is for another artwork.");
    expect(await refusal({ ...VALUE, shares: { [SELLER]: "1000" } })).toBe("This listing doesn't pay the artist's royalty.");
    expect(await refusal({ ...VALUE, expiry_time: "2026-12-14T11:00:00Z" })).toBe("This listing has expired.");
    expect(await refusal({ ...VALUE, currency: { fa12: "KT1x" } })).toBe("This listing can only be bought on objkt.");
    expect(await refusal("garbage")).toBe("This listing has sold or been taken down.");
  });

  test("a refusal carries the artwork with its listings up to date: a listing that sold leaves its card and the page", async () => {
    const offer = { seller: SELLER, priceMutez: 2_500_000, editions: 3, marketplace: "objktcom", ask: 289 };
    const edition = { cap: 3, minted: 3, sold: 3, closed: false, mintEnd: null, floorMutez: 1_000_000, retired: false, historyCount: 0, commercialFloorMutez: null, commercial: false };
    const facts = { edition, sale: null, commercialPriceMutez: null, salesPaused: false };
    resetMemoryDb({
      media: [
        minted(ARTWORK, {
          nft: {
            ...minted(ARTWORK).nft,
            status: "sold",
            chain: { state: "sold-out", sold: 3, facts, readAt: "2026-12-14T11:00:00.000Z" },
            resale: { lowestMutez: 2_500_000, listings: 1, editions: 3, offers: [offer] },
          },
        }),
      ],
    });
    // Bought out: the marketplace no longer holds the ask, while objkt's index still lists it.
    chain.asks = new Map();
    chain.listings = [offer];
    const { status, body } = await reply(post(String(ARTWORK)));
    expect(status).toBe(409);
    expect(body).toMatchObject({ ok: false, error: "This listing has sold or been taken down.", item: { id: String(ARTWORK) } });
    // A newer read than the page's copy, so the page keeps this one (newerItem).
    expect(body.item.token).toMatchObject({ resale: null, readAt: NOW.toISOString() });
    const stored = memory.collections.media.find((doc) => String(doc._id) === String(ARTWORK))!.nft as { resale: unknown; chain: { readAt: string } };
    expect(stored.resale).toBeNull();
    expect(stored.chain.readAt).toBe(NOW.toISOString());
    expect(revalidated).toContain("/(site)/nft:layout");
  });

  test("TzKT down: a plain 502", async () => {
    chain.down = true;
    expect(await reply(post(String(ARTWORK)))).toEqual({ status: 502, body: { ok: false, error: "The chain can't be read right now. Try again shortly." } });
  });
});
