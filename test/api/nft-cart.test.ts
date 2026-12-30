import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The cart asks this public route for its artworks as the chain holds them now (all read together), and — with
// the purchase's hash — whether TzKT shows every one of them bought. Every fact comes from TzKT, never the browser.

const { chain, limits, revalidated } = vi.hoisted(() => ({
  chain: {
    bigmaps: new Map<string, unknown>(),
    paused: false,
    group: [] as Record<string, unknown>[],
    down: false,
    /** What the wallet asked about has bought on the sale contract, by token id. */
    bought: new Map<string, number>(),
    /** Requests for the editions big map: one per read of the whole cart. */
    reads: 0,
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
vi.mock("@/lib/server/tzkt", () => {
  const up = () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
  };
  return {
    tzktStorage: async () => (up(), { paused: chain.paused }),
    tzktHeadLevel: async () => (up(), 6_166_000),
    tzktBigMapValues: async (_contract: string, map: string, keys: string[]) => {
      up();
      if (map === "editions") chain.reads += 1;
      return new Map(keys.flatMap((key) => (chain.bigmaps.has(`${map}:${key}`) ? [[key, chain.bigmaps.get(`${map}:${key}`)]] : [])));
    },
    tzktTokenCounts: async (_contract: string, ids: string[]) => (up(), new Map(ids.map((id) => [id, { holders: 1, burned: 0 }]))),
    tzktGroupTransactions: async () => (up(), chain.group),
    tzktWalletTokens: async () => (up(), new Map<string, number>()),
    tzktWalletBought: async () => (up(), chain.bought),
    tzktOffersFor: async () => (up(), new Map()),
  };
});

const soon = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/watch/soon", () => ({ scheduleContractCheck: soon }));

import { POST } from "@/app/api/nft/cart/route";
import { forgetListingReads, READ_EVERY_MS } from "@/lib/server/nft-listing";
import { forgetActivity } from "@/lib/server/nft-activity";

const NOW = new Date("2026-12-11T12:00:00Z");
const FOUR = new ObjectId();
const FIVE = new ObjectId();
const HIDDEN = new ObjectId();
const HASH = `oo${"A".repeat(49)}`;
// v4: the 10 copies exist from registration; 2 have sold.
const EDITION = { cap: "10", floor: "1000000", minted: "10", sold: "2", closed: false, retired: false, mint_end: null, commercial: false, history_count: "0", commercial_floor: null };
const SALE = { end: null, price: "2000000", start: "2026-12-11T10:00:00Z", paused: false, max_per_wallet: "3" };

const minted = (_id: ObjectId, tokenId: number, over: Record<string, unknown> = {}) => ({
  _id,
  title: `Edition ${tokenId}`,
  categories: ["nft"],
  isPublic: true,
  createdAt: new Date("2026-12-10T00:00:00Z"),
  mint: { royaltyPercent: 10, licenceVersion: "2.0", floorMutez: 1_000_000 },
  nft: {
    currency: "XTZ",
    editionType: "limited",
    status: "coming-soon",
    price: null,
    onchain: { network: "shadownet", contract: TEZOS_CONTRACTS.collection, tokenId, metadataUri: `ipfs://${tokenId}` },
  },
  ...over,
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3200/api/nft/cart", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { host: "localhost:3200", "content-type": "application/json", ...headers },
    })
  );

const ids = (...objectIds: ObjectId[]) => objectIds.map(String);
const storedChain = (id: ObjectId) =>
  (memory.collections.media.find((doc) => String(doc._id) === String(id))!.nft as { chain?: Record<string, unknown> }).chain;

// As lib/server/tzkt.ts hands them over (TzktTransaction): a purchase is the collection's buy, naming the sale.
const buy = (tokenId: string, status = "applied") => ({
  hash: HASH,
  level: 1,
  status,
  sender: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq",
  target: TEZOS_CONTRACTS.collection,
  entrypoint: "buy",
  value: { seller: TEZOS_CONTRACTS.sale, token_id: tokenId, quantity: "1", recipient: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", commercial: false },
  errors: status === "applied" ? [] : ["michelson_v1.script_rejected"],
});

beforeEach(() => {
  vi.stubEnv("NFT_TEST_MINTING", "1");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  forgetListingReads();
  forgetActivity();
  Object.assign(chain, { paused: false, group: [], down: false, reads: 0, bought: new Map() });
  chain.bigmaps = new Map<string, unknown>([
    ["editions:4", EDITION],
    ["sales:4", SALE],
    ["editions:5", { ...EDITION, cap: "1", minted: "1", sold: "0" }],
    ["sales:5", { ...SALE, price: "5000000", max_per_wallet: "1" }],
  ]);
  limits.clear();
  soon.mockClear();
  revalidated.length = 0;
  resetMemoryDb({ media: [minted(FOUR, 4), minted(FIVE, 5), minted(HIDDEN, 6, { isPublic: false })] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("refusals before anything is read", () => {
  test("another site, or a body that doesn't name 1 to 10 distinct artworks, or a malformed hash", async () => {
    expect((await post({ ids: ids(FOUR) }, { origin: "https://evil.example" })).status).toBe(403);
    for (const body of [
      "not json",
      [1],
      {},
      { ids: [] },
      { ids: "x" },
      { ids: ["nope"] },
      { ids: [String(FOUR), String(FOUR)] },
      { ids: Array.from({ length: 11 }, () => String(new ObjectId())) },
      { ids: [42] },
      { ids: ids(FOUR), hash: "op1" },
      { ids: ids(FOUR), hash: 7 },
      { ids: ids(FOUR), padding: "A".repeat(5_000) },
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(chain.reads).toBe(0);
  });

  test("nothing is sold where minting isn't open", async () => {
    vi.stubEnv("NFT_TEST_MINTING", "");
    expect((await post({ ids: ids(FOUR) })).status).toBe(404);
    expect(chain.reads).toBe(0);
  });

  test("limited per visitor and for the whole site", async () => {
    limits.add("nft-cart");
    expect((await post({ ids: ids(FOUR) })).status).toBe(429);
    limits.clear();
    limits.add("nft-cart-site");
    expect((await post({ ids: ids(FOUR) })).status).toBe(429);
    expect(chain.reads).toBe(0);
  });
});

describe("the cart's artworks as the chain holds them now", () => {
  test("all read together, in the order asked; the ones no longer sold here are named", async () => {
    const unknown = new ObjectId();
    const body = await (await post({ ids: ids(FIVE, HIDDEN, FOUR, unknown) })).json();
    expect(body.state).toBe("read");
    expect(body.items.map((item: { id: string }) => item.id)).toEqual(ids(FIVE, FOUR));
    expect(body.items[0]).toMatchObject({ token: { tokenId: 5, priceMutez: 5_000_000 } });
    expect(body.items[1]).toMatchObject({ token: { tokenId: 4, priceMutez: 2_000_000 }, nft: { editionsRemaining: 8 } });
    expect(body.missing).toEqual(ids(HIDDEN, unknown));
    expect(chain.reads).toBe(1);
    expect(storedChain(FOUR)).toMatchObject({ sold: 2 });
    expect(revalidated).toEqual(["/(site)/nft:layout", "/(play)/nft:layout", "/play:layout"]);
  });

  test("with a wallet: what it has bought of each, by token id; a malformed wallet is refused", async () => {
    chain.bought = new Map([["4", 1]]);
    const body = await (await post({ ids: ids(FOUR, FIVE), wallet: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq" })).json();
    expect(body).toMatchObject({ ok: true, state: "read", bought: { 4: 1 } });
    expect((await (await post({ ids: ids(FOUR) })).json()).bought).toBeUndefined();
    for (const wallet of ["", "tz1short", 42, TEZOS_CONTRACTS.collection]) {
      expect((await post({ ids: ids(FOUR), wallet })).status).toBe(400);
    }
  });

  test("read again within 10 s: the stored facts answer; later, TzKT is asked again", async () => {
    await post({ ids: ids(FOUR, FIVE) });
    chain.bigmaps.set("sales:4", { ...SALE, price: "3000000" });
    expect((await (await post({ ids: ids(FOUR, FIVE) })).json()).items[0].token.priceMutez).toBe(2_000_000);
    expect(chain.reads).toBe(1);
    vi.setSystemTime(new Date(NOW.getTime() + READ_EVERY_MS + 1));
    expect((await (await post({ ids: ids(FOUR, FIVE) })).json()).items[0].token.priceMutez).toBe(3_000_000);
    expect(chain.reads).toBe(2);
  });

  test("a token TzKT answers without its edition keeps what was stored", async () => {
    chain.bigmaps.delete("editions:5");
    const body = await (await post({ ids: ids(FOUR, FIVE) })).json();
    expect(body.items).toHaveLength(2);
    expect(storedChain(FIVE)).toBeUndefined();
    expect(storedChain(FOUR)).toMatchObject({ sold: 2 });
  });

  test("TzKT down: a plain 502, nothing stored", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    chain.down = true;
    const res = await post({ ids: ids(FOUR) });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "The chain can't be read right now. Try again shortly." });
    expect(storedChain(FOUR)).toBeUndefined();
  });
});

describe("the purchase's confirmation", () => {
  test("not indexed yet: pending with the latest block, nothing re-read", async () => {
    expect(await (await post({ ids: ids(FOUR, FIVE), hash: HASH })).json()).toEqual({ ok: true, state: "pending", head: 6_166_000 });
    expect(chain.reads).toBe(0);
  });

  test("a group that didn't buy every artwork in the cart isn't the cart's purchase", async () => {
    chain.group = [buy("4")];
    expect(await (await post({ ids: ids(FOUR, FIVE), hash: HASH })).json()).toEqual({ ok: true, state: "unrelated" });
  });

  test("anything in the group not applied: failed — the chain applies a group whole or not at all", async () => {
    chain.group = [buy("4", "backtracked"), buy("5", "failed")];
    expect(await (await post({ ids: ids(FOUR, FIVE), hash: HASH })).json()).toEqual({ ok: true, state: "failed" });
    expect(soon).not.toHaveBeenCalled();
  });

  test("every purchase applied: all re-read at once, even right after another read", async () => {
    await post({ ids: ids(FOUR, FIVE) });
    chain.bigmaps.set("editions:4", { ...EDITION, sold: "3" });
    chain.bigmaps.set("editions:5", { ...EDITION, cap: "1", minted: "1", sold: "1" });
    chain.group = [buy("4"), buy("5")];
    const body = await (await post({ ids: ids(FOUR, FIVE), hash: HASH })).json();
    expect(body.state).toBe("confirmed");
    expect(body.items.map((item: { nft: { editionsRemaining: number } }) => item.nft.editionsRemaining)).toEqual([7, 0]);
    expect(chain.reads).toBe(2);
    // One contract check for the whole group, so the admin's alert follows at once.
    expect(soon.mock.calls).toEqual([[HASH]]);
  });
});
