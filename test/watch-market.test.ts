import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { ADMIN, MAKER, makeOffer, newMarketChain, offerValue, type MarketChain } from "@/test/support/market-chain";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { CollectionMarketEvent } from "@/lib/server/objkt";

// What the watch says about objkt (NFT3k): each new offer once, by push and email and on the Alerts screen, a flood of
// them held to a few messages, and each sale between collectors with the royalty it paid.

const { box, objkt, sent, holds } = vi.hoisted(() => ({
  box: { chain: null as unknown },
  objkt: { events: [] as unknown[], down: false, royalties: new Map<string, unknown>() },
  sent: [] as { title: string; body: string; kind: string; url: string }[],
  /** Copies the admin wallet holds, by token id. */
  holds: { tokens: new Map<string, number>() },
}));
const chain = () => box.chain as MarketChain;
const EDITION = { cap: "5", minted: "5", sold: "2", closed: false, mint_end: null, floor: "1000000", retired: false, history_count: "0", commercial_floor: null, commercial: false };

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/server/tzkt-market", async () => ({
  ...(await import("@/test/support/market-chain")).marketReads(() => box.chain as MarketChain),
  tzktRoyaltiesPaid: async (hash: string) => {
    if (!objkt.royalties.has(hash)) throw new Error("TzKT doesn't show that operation.");
    return objkt.royalties.get(hash);
  },
}));
vi.mock("@/lib/server/tzkt", () => ({
  tzktBigMapValues: async (_contract: string, map: string, keys: string[]) => new Map(keys.map((key) => [key, map === "royalties" ? "1000" : EDITION])),
  tzktTokenFacts: async () => new Map(),
  tzktWalletTokens: async () => holds.tokens,
  tzktStorage: async () => ({ administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", guardian: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", payout: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", paused: false }),
}));
vi.mock("@/lib/server/objkt", () => ({
  objktEventsAfter: async (after: number) => {
    if (objkt.down) throw new Error("objkt did not answer: timeout");
    return (objkt.events as CollectionMarketEvent[]).filter((event) => event.id > after);
  },
  objktNewestEventId: async () => {
    if (objkt.down) throw new Error("objkt did not answer: timeout");
    return (objkt.events as CollectionMarketEvent[]).at(-1)?.id ?? 0;
  },
}));
vi.mock("@/lib/server/watch/deliver", () => ({
  deliverWatchAlert: async (message: { title: string; body: string; url: string }, kind: string) => {
    sent.push({ title: message.title, body: message.body, url: message.url, kind });
    return { reached: true, failed: false };
  },
}));

import { keepMarketOfferAlerts } from "@/lib/server/alerts/market-offers";
import { syncMarketOffers } from "@/lib/server/nft-market-sync";
import { checkMarket } from "@/lib/server/watch/market";

const db = memoryDb as unknown as Db;
const NOW = new Date("2026-12-29T12:00:00Z");
const alerts = () => memory.collections.admin_alerts as { key: string; severity: string; title: string; state: string; normalAt: Date | null; readAt?: Date | null }[];
const sale = (id: number, over: Partial<CollectionMarketEvent> = {}): CollectionMarketEvent => ({
  id,
  tokenId: "4",
  type: "list_buy",
  priceMutez: 5_000_000,
  amount: 1,
  from: MAKER,
  to: ADMIN,
  timestamp: "2026-12-29T11:00:00Z",
  hash: `op${id}`,
  marketplace: "objktcom",
  ...over,
});

beforeEach(() => {
  box.chain = newMarketChain();
  Object.assign(objkt, { events: [], down: false, royalties: new Map() });
  holds.tokens = new Map();
  sent.length = 0;
  resetMemoryDb({
    media: [{ _id: "muse", title: "Muse", categories: ["nft"], nft: { onchain: { network: TEZOS_CONTRACTS.network, contract: TEZOS_CONTRACTS.collection, tokenId: 4 } } }],
    nft_chain: [],
    nft_drafts: [],
    admin_alerts: [],
    watch_state: [],
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("new offers on objkt", () => {
  test("each told once, on the Alerts screen and sent, opening its alert", async () => {
    makeOffer(chain(), 119, offerValue(5));
    await checkMarket(db, NOW);
    await checkMarket(db, NOW);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: "New offer on objkt: 5 XTZ for “Muse”", kind: "routine", url: expect.stringContaining("/admin/alerts?alert=") });
    expect(sent[0]!.body).toContain("Only a collector who holds a copy can accept it");
    expect(alerts()).toHaveLength(1);
    expect(alerts()[0]).toMatchObject({ key: `contracts:objkt-offer:${TEZOS_CONTRACTS.objktMarketplace}:119`, severity: "news", state: "open" });
  });

  test("one his admin wallet can accept asks for a look", async () => {
    holds.tokens = new Map([["4", 1]]);
    makeOffer(chain(), 119, offerValue(5));
    await checkMarket(db, NOW);
    expect(sent[0]!.body).toContain("Your admin wallet holds a copy: accept it in Collections → Offers");
    expect(alerts()[0]).toMatchObject({ severity: "warning" });
  });

  test("one his admin wallet made itself isn't his to accept, copy or not", async () => {
    holds.tokens = new Map([["4", 1]]);
    makeOffer(chain(), 119, offerValue(5, { creator: ADMIN }));
    await checkMarket(db, NOW);
    expect(sent[0]!.body).toBe("From your admin wallet. Only a collector who holds a copy can accept it, on your site or on objkt. You get your royalty if one does.");
    expect(alerts()[0]).toMatchObject({ severity: "news" });
  });

  test("seen by the admin's own read first: still sent by the watch, and one alert", async () => {
    makeOffer(chain(), 119, offerValue(5));
    await keepMarketOfferAlerts(db, await syncMarketOffers(db, NOW), NOW);
    expect(sent).toEqual([]);
    expect(alerts()).toHaveLength(1);
    await checkMarket(db, NOW);
    expect(sent).toHaveLength(1);
    expect(alerts()).toHaveLength(1);
  });

  test("ended on objkt, its alert ends read; only out of sight, it stays", async () => {
    makeOffer(chain(), 119, offerValue(5));
    await checkMarket(db, NOW);
    // Its artwork's royalty isn't paid any more, say: no longer shown, still open on objkt.
    chain().open.set(119, offerValue(5, { shares: {} }));
    await checkMarket(db, NOW);
    expect(alerts()[0]).toMatchObject({ normalAt: null });
    chain().open.clear();
    await checkMarket(db, NOW);
    expect(alerts()[0]!.normalAt).not.toBeNull();
    expect(alerts()[0]!.readAt).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  test("a flood is five messages at most, each offer with its own alert", async () => {
    for (let id = 1; id <= 8; id += 1) makeOffer(chain(), id, offerValue(id));
    await checkMarket(db, NOW);
    expect(sent).toHaveLength(5);
    expect(sent.at(-1)!.title).toBe("4 more offers on objkt");
    expect(alerts()).toHaveLength(8);
  });

  test("one for any artwork is told and not shown; one too low says nothing", async () => {
    makeOffer(chain(), 1, offerValue(3, { token: { address: TEZOS_CONTRACTS.collection, token_id: null } }));
    makeOffer(chain(), 2, offerValue(0.5));
    await checkMarket(db, NOW);
    expect(sent.map(({ title }) => title)).toEqual(["New offer on objkt: 3 XTZ for any of your artworks"]);
    expect(memory.collections.media[0]!.nft).not.toMatchObject({ marketOffers: [{}] });
  });
});

describe("sales between collectors", () => {
  test("starts with what sells from now on; then each sale once, with its royalty", async () => {
    objkt.events = [sale(70)];
    await checkMarket(db, NOW);
    expect(sent).toEqual([]);
    objkt.events.push(sale(71, { type: "list_create" }), sale(72));
    objkt.royalties.set("op72", { tezMutez: 750_000, wrappedMutez: 0 });
    await checkMarket(db, NOW);
    await checkMarket(db, NOW);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ title: "“Muse” sold on objkt for 5 XTZ", kind: "routine" });
    expect(sent[0]!.body).toBe("tz1cmeU…RgLWq sold it to your admin wallet. Your royalty of 0.75 XTZ is in your payout wallet.");
    expect(alerts().map(({ key, severity }) => [key, severity])).toEqual([["contracts:resales:72", "news"]]);
  });

  test("objkt or TzKT not answering only makes it late, and never stops the other", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await checkMarket(db, NOW);
    objkt.down = true;
    objkt.events = [sale(72)];
    makeOffer(chain(), 119, offerValue(5));
    await checkMarket(db, NOW);
    expect(sent.map(({ title }) => title)).toEqual(["New offer on objkt: 5 XTZ for “Muse”"]);
    objkt.down = false;
    chain().down = true;
    await checkMarket(db, NOW);
    // The royalty isn't known yet: the sale is told without one, never as "none".
    expect(sent.at(-1)).toMatchObject({ title: "“Muse” sold on objkt for 5 XTZ", body: "tz1cmeU…RgLWq sold it to your admin wallet." });
    expect(errors).toHaveBeenCalledTimes(2);
  });
});
