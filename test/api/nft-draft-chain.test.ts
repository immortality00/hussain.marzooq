import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";
import { textToHex } from "@/lib/nft/ipfs-cid";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

const { chain, pinata, created, ledger } = vi.hoisted(() => ({
  chain: {
    calls: [] as Record<string, unknown>[],
    head: 100,
    admin: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
    bigmaps: new Map<string, unknown>(),
    down: false,
    indexed: [] as boolean[],
    indexedAsked: 0,
    // What a token's own file says, as TzKT gives it: null until it has read it.
    words: null as { name: string; description: string; tags: string[] } | null | "fail",
    wordsAsked: [] as number[],
  },
  pinata: { listed: [] as { id: string; keyvalues: Record<string, string> }[], deleted: [] as string[], labelled: [] as [string, Record<string, string>][] },
  created: [] as Record<string, unknown>[],
  ledger: [] as string[],
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async () => ({ limited: false, count: 1, resetAt: "" }),
}));
vi.mock("@/lib/server/admin-media", () => ({
  savedAdminMedia: async (_db: unknown, doc: Record<string, unknown>) => ({ item: { ...doc, id: String(doc._id) }, listItem: { id: String(doc._id) } }),
}));
vi.mock("@/app/api/_lib/revalidate", () => ({ revalidateMediaSurfaces: () => undefined }));
vi.mock("@/lib/server/tzkt", () => ({
  tzktCalls: async (input: { entrypoint: string; hash?: string }) => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
    return chain.calls.filter((call) => call.entrypoint === input.entrypoint && (!input.hash || call.hash === input.hash));
  },
  tzktHeadLevel: async () => chain.head,
  tzktStorage: async () => ({ administrator: chain.admin, paused: false }),
  tzktBigMapValue: async (_contract: string, map: string, key: string) => chain.bigmaps.get(`${map}:${key}`) ?? null,
  tzktTokenCounts: async (_contract: string, ids: string[]) => new Map(ids.map((id) => [id, { holders: 0, burned: 0 }])),
  tzktOffersFor: async () => new Map(),
  tzktOfferRoyalty: async () => null,
  tzktTokenWords: async (_contract: string, tokenId: number) => {
    chain.wordsAsked.push(tokenId);
    if (chain.words === "fail") throw new Error("TzKT did not answer: timeout");
    return chain.words;
  },
  tzktOperationIndexed: async () => {
    chain.indexedAsked += 1;
    return chain.indexed.shift() ?? true;
  },
}));
vi.mock("@/lib/server/pinata", () => ({
  listPinataFilesFor: async () => pinata.listed,
  deletePinataFile: async (id: string) => {
    pinata.deleted.push(id);
  },
  labelPinataFile: async (id: string, labels: Record<string, string>) => {
    pinata.labelled.push([id, labels]);
  },
}));
vi.mock("@/lib/server/upload-ledger", () => ({
  discardPendingUpload: async (_db: unknown, publicId: string) => {
    ledger.push(publicId);
    return "deleted";
  },
}));
vi.mock("@/app/api/media/create/_lib/create-media", () => ({
  createMediaItem: async (_db: unknown, input: Record<string, unknown>, extra: Record<string, unknown>) => {
    const { memory: store } = await import("@/test/support/memory-db");
    const doc = { _id: new ObjectId(), title: input.title, ...extra };
    (store.collections.media ??= []).push(doc);
    created.push(doc);
    return { ok: true, found: doc, created: true, posterMissing: false, deliveryError: null, draftError: null };
  },
}));

const soon = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/watch/soon", () => ({ scheduleContractCheck: soon }));

import { POST as confirm } from "@/app/api/admin/nft/drafts/[id]/confirm/route";
import { POST as finish } from "@/app/api/admin/nft/drafts/[id]/finish/route";
import { POST as discard } from "@/app/api/admin/nft/drafts/[id]/discard/route";
import { POST as refresh } from "@/app/api/admin/nft/tokens/[id]/refresh/route";
import { POST as history } from "@/app/api/admin/nft/tokens/[id]/history/route";
import { sweepNftDrafts } from "@/lib/server/nft-draft-sweep";
import { offerRecordKey } from "@/lib/server/alerts/offers";
import { memoryDb } from "@/test/support/memory-db";

const URI = "ipfs://bafkreifsop56ykvqvjuwu6wl3lscobxdvrqs66e73od3fv5xj4sgplbuqi";
const HEX = textToHex(URI);
const HASH = "oonA5UxYumREZRK8z3RpmdeFCYa9NpWX5hSbvSnJKVmpsh253KU";
const DRAFT = new ObjectId();
const REGISTRATION = { cap: 1, mintEnd: null, floorMutez: 2_000_000, commercialFloorMutez: null };
// v4: registering a 1/1 makes its copy at once, held by the collection until bought.
const EDITION = { cap: "1", floor: "2000000", minted: "1", sold: "0", closed: false, retired: false, mint_end: null, commercial: false, history_count: "0", commercial_floor: null };

const ctx = (id: ObjectId | string) => ({ params: Promise.resolve({ id: String(id) }) });
const call = (handler: (req: Request, c: ReturnType<typeof ctx>) => Promise<Response>, id: ObjectId | string, body: unknown = {}) =>
  handler(new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) }), ctx(id));

function seedDraft(over: Record<string, unknown> = {}) {
  resetMemoryDb({
    nft_drafts: [
      {
        _id: DRAFT,
        state: "built",
        network: "shadownet",
        title: "Dune",
        mint: { metadataUri: URI, edition: { type: "1/1" }, files: { artifact: { id: "original" }, display: { id: "display" }, thumbnail: { id: "thumb" } }, metadataId: "metadata", floorMutez: 2_000_000 },
        registration: REGISTRATION,
        media: { title: "Dune", asset: { publicId: "hm_visuals/media/nfts/dune" } },
        createdAt: new Date(),
        updatedAt: new Date(),
        ...over,
      },
    ],
  });
}

function registerOnChain(over: Record<string, unknown> = {}, sender = chain.admin) {
  chain.calls.push({
    hash: HASH,
    level: 90,
    status: "applied",
    sender,
    target: TEZOS_CONTRACTS.collection,
    entrypoint: "register",
    value: { metadata_uri: HEX, cap: "1", floor: "2000000", mint_end: null, commercial_floor: null, ...over },
    errors: [],
  });
  chain.bigmaps.set(`uris:${HEX}`, "7");
  chain.bigmaps.set("editions:7", EDITION);
}

const draft = () => memory.collections.nft_drafts![0] as Record<string, unknown> | undefined;

beforeEach(() => {
  process.env.NFT_TEST_MINTING = "1";
  seedDraft();
  Object.assign(chain, { calls: [], head: 100, down: false });
  chain.bigmaps.clear();
  pinata.listed = [{ id: "pin-1", keyvalues: {} }, { id: "pin-2", keyvalues: {} }, { id: "a-token-has-it", keyvalues: { minted: "yes" } }];
  pinata.labelled = [];
  pinata.deleted = [];
  created.length = 0;
  ledger.length = 0;
});

describe("confirm", () => {
  test("pending until the registration is on the chain and final", async () => {
    expect(await (await call(confirm, DRAFT, { operationHash: HASH })).json()).toMatchObject({ state: "pending" });
    expect(draft()).toMatchObject({ state: "submitted", operationHash: HASH });
    registerOnChain();
    chain.head = 91;
    expect(await (await call(confirm, DRAFT)).json()).toMatchObject({ state: "pending" });
  });

  test("final and matching: the draft is registered with its token id", async () => {
    registerOnChain();
    expect(await (await call(confirm, DRAFT)).json()).toEqual({ ok: true, state: "registered", tokenId: 7 });
    expect(draft()).toMatchObject({ state: "registered", onchain: { tokenId: 7, operationHash: HASH, metadataUri: URI, contract: TEZOS_CONTRACTS.collection } });
  });

  test("refused by the chain, or holding other values, is never registered", async () => {
    chain.calls.push({ hash: HASH, level: 90, status: "failed", sender: chain.admin, target: TEZOS_CONTRACTS.collection, entrypoint: "register", value: {}, errors: ["michelson_v1.script_rejected"] });
    const failed = await call(confirm, DRAFT);
    expect(failed.status).toBe(409);
    expect(await failed.json()).toMatchObject({ state: "failed" });

    chain.calls = [];
    registerOnChain({ floor: "1" });
    const other = await (await call(confirm, DRAFT)).json();
    expect(other).toMatchObject({ state: "mismatch" });
    expect(other.error).toContain("floor");

    chain.calls = [];
    registerOnChain({}, "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb");
    expect((await (await call(confirm, DRAFT)).json()).error).toContain("sender");
    expect(draft()!.state).toBe("built");
  });

  test("a malformed hash is ignored, an unknown draft 404s, TzKT failing is a 502", async () => {
    await call(confirm, DRAFT, { operationHash: "not-a-hash" });
    expect(draft()!.state).toBe("built");
    expect((await call(confirm, new ObjectId())).status).toBe(404);
    expect((await call(confirm, "abc")).status).toBe(400);
    chain.down = true;
    expect((await call(confirm, DRAFT)).status).toBe(502);
  });
});

describe("finish", () => {
  test("creates the item once, with its chain record, and finishing again returns it", async () => {
    registerOnChain();
    await call(confirm, DRAFT);
    const first = await (await call(finish, DRAFT)).json();
    expect(first).toMatchObject({ ok: true, created: true });
    expect(created).toHaveLength(1);
    expect(created[0]!.nft).toMatchObject({
      currency: "XTZ",
      editionType: "1/1",
      editionsTotal: 1,
      status: "coming-soon",
      price: null,
      marketplaceUrl: `https://shadownet.objkt.com/tokens/${TEZOS_CONTRACTS.collection}/7`,
      onchain: { tokenId: 7 },
    });
    expect(draft()).toMatchObject({ state: "saved" });
    expect(await (await call(finish, DRAFT)).json()).toMatchObject({ ok: true, created: false });
    expect(created).toHaveLength(1);
  });

  test("the artwork is saved with its chain facts, so its window can take an offer at once, listed or not", async () => {
    registerOnChain();
    await call(confirm, DRAFT);
    await call(finish, DRAFT);
    const saved = memory.collections.media!.find((doc) => doc._id === created[0]!._id)!;
    expect(saved).toMatchObject({ nft: { status: "coming-soon", chain: { retired: false, closed: false, sold: 0, facts: { edition: { cap: 1 }, sale: null } } } });
  });

  test("a chain that can't be read then doesn't stop the save: the next sync reads its facts", async () => {
    registerOnChain();
    await call(confirm, DRAFT);
    const edition = chain.bigmaps.get("editions:7");
    chain.bigmaps.delete("editions:7");
    expect(await (await call(finish, DRAFT)).json()).toMatchObject({ ok: true, created: true });
    expect(memory.collections.media!.find((doc) => doc._id === created[0]!._id)!.nft).not.toHaveProperty("chain");
    chain.bigmaps.set("editions:7", edition);
  });

  test("a draft not registered can't be finished", async () => {
    expect((await call(finish, DRAFT)).status).toBe(409);
    expect(created).toHaveLength(0);
  });
});

describe("discard", () => {
  test("nothing sent: deletes its pinned files, its site copy and the draft", async () => {
    expect((await call(discard, DRAFT, { notSent: true })).status).toBe(200);
    expect(pinata.deleted).toEqual(["pin-1", "pin-2"]);
    expect(ledger).toEqual(["hm_visuals/media/nfts/dune"]);
    expect(draft()).toBeUndefined();
  });

  test("never while its registration could still land", async () => {
    seedDraft({ state: "submitted", operationHash: HASH });
    expect((await call(discard, DRAFT, { notSent: true })).status).toBe(409);
    expect((await call(discard, DRAFT, { notSent: false })).status).toBe(409);
    expect(pinata.deleted).toEqual([]);
    seedDraft({ state: "submitted", updatedAt: new Date(Date.now() - 2 * 3_600_000) });
    expect((await call(discard, DRAFT)).status).toBe(200);
  });

  test("never once it is on the chain; a refusal by the chain can be discarded", async () => {
    registerOnChain();
    expect((await call(discard, DRAFT, { notSent: true })).status).toBe(409);
    seedDraft({ state: "registered" });
    expect((await call(discard, DRAFT, { notSent: true })).status).toBe(409);
    seedDraft({ state: "submitted" });
    chain.calls = [{ hash: HASH, level: 90, status: "failed", sender: chain.admin, target: TEZOS_CONTRACTS.collection, entrypoint: "register", value: {}, errors: [] }];
    expect((await call(discard, DRAFT)).status).toBe(200);
  });
});

describe("the sweep", () => {
  test("after a day: a registered artwork moves on to be finished, anything else is deleted", async () => {
    const old = new Date(Date.now() - 25 * 3_600_000);
    seedDraft({ updatedAt: old });
    registerOnChain();
    expect(await sweepNftDrafts(memoryDb as never)).toEqual({ checked: 1, removed: 0 });
    expect(draft()).toMatchObject({ state: "registered" });

    seedDraft({ updatedAt: old });
    chain.calls = [];
    expect(await sweepNftDrafts(memoryDb as never)).toEqual({ checked: 1, removed: 1 });
    expect(draft()).toBeUndefined();

    seedDraft();
    expect(await sweepNftDrafts(memoryDb as never)).toEqual({ checked: 0, removed: 0 });
  });
});

describe("a minted artwork's token", () => {
  const MEDIA = new ObjectId();
  const seedMinted = (nft: Record<string, unknown> = {}) =>
    resetMemoryDb({ media: [{ _id: MEDIA, title: "Dune", updatedAt: new Date("2026-11-01"), nft: { status: "coming-soon", onchain: { tokenId: 7 }, ...nft } }] });

  test("refresh keeps the site's copy in step with the chain, leaving updatedAt alone", async () => {
    seedMinted();
    chain.bigmaps.set("editions:7", { ...EDITION, sold: "0" });
    chain.bigmaps.set("sales:7", { end: null, price: "3000000", start: "2026-11-01T00:00:00Z", paused: false, max_per_wallet: "1" });
    const json = await (await call(refresh, MEDIA)).json();
    expect(json.chain.sale.priceMutez).toBe(3_000_000);
    const doc = memory.collections.media![0] as { nft: Record<string, unknown>; updatedAt: Date };
    expect(doc.nft).toMatchObject({ status: "available", price: 3, editionsRemaining: 1, chain: { retired: false, closed: false, sold: 0 } });
    expect(doc.updatedAt).toEqual(new Date("2026-11-01"));
  });

  // The first mainnet token: its record held only what the site had typed, while the token says the statement too.
  const SAID = { name: "Happy New Year", description: "Every work is a decision — … Just a small interactive NFT", tags: ["nft", "interactive-nft"] };
  const seedRecord = (mint: Record<string, unknown>) => {
    seedMinted();
    chain.bigmaps.set("editions:7", { ...EDITION, sold: "0" });
    chain.wordsAsked = [];
    (memory.collections.media![0] as Record<string, unknown>).mint = { metadataUri: URI, name: "Happy New Year", description: "Just a small interactive NFT", ...mint };
  };
  const record = () => (memory.collections.media![0] as { mint: Record<string, unknown> }).mint;

  test("a record that doesn't know the token's own words reads them from the chain, once", async () => {
    seedRecord({});
    chain.words = SAID;
    const json = await (await call(refresh, MEDIA)).json();
    expect(record()).toMatchObject({ ...SAID, metadataUri: URI });
    expect(json.item.mint).toMatchObject(SAID);
    expect((memory.collections.media![0] as { updatedAt: Date }).updatedAt).toEqual(new Date("2026-11-01"));
    await call(refresh, MEDIA);
    expect(chain.wordsAsked).toEqual([7]);
  });

  test("words TzKT can't give yet change nothing and never fail the refresh", async () => {
    for (const words of [null, "fail"] as const) {
      seedRecord({});
      chain.words = words;
      expect((await call(refresh, MEDIA)).status).toBe(200);
      expect(record()).toEqual({ metadataUri: URI, name: "Happy New Year", description: "Just a small interactive NFT" });
    }
    seedRecord({ tags: [] });
    await call(refresh, MEDIA);
    expect(chain.wordsAsked).toEqual([]);
  });

  test("after an action, refresh waits for TzKT to show its operation, then keeps the chain facts", async () => {
    seedMinted();
    chain.bigmaps.set("editions:7", { ...EDITION, sold: "0" });
    chain.bigmaps.set("sales:7", { end: null, price: "3000000", start: "2026-11-01T00:00:00Z", paused: true, max_per_wallet: "1" });
    chain.indexed = [false, true];
    chain.indexedAsked = 0;
    soon.mockClear();
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const reply = call(refresh, MEDIA, { hash: HASH });
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    expect((await reply).status).toBe(200);
    expect(chain.indexedAsked).toBe(2);
    expect(soon.mock.calls).toEqual([[HASH]]);
    const doc = memory.collections.media![0] as { nft: Record<string, unknown> };
    expect(doc.nft).toMatchObject({ price: null, chain: { state: "paused", facts: { sale: { paused: true, priceMutez: 3_000_000 }, salesPaused: false } } });
  });

  test("a body that isn't an operation hash doesn't make refresh wait", async () => {
    seedMinted();
    chain.bigmaps.set("editions:7", { ...EDITION, sold: "0" });
    chain.indexedAsked = 0;
    soon.mockClear();
    expect((await call(refresh, MEDIA, { hash: "not-a-hash" })).status).toBe(200);
    expect(chain.indexedAsked).toBe(0);
    expect(soon).not.toHaveBeenCalled();
  });

  test("an offer answered from the Collections page reads its alert, and no other", async () => {
    seedMinted();
    chain.bigmaps.set("editions:7", EDITION);
    const alert = (key: string) => ({ _id: new ObjectId(), key, openKey: key, state: "open", severity: "warning", readAt: null, steps: [] });
    memory.collections.admin_alerts = [alert(offerRecordKey(3)), alert(offerRecordKey(4))];
    expect((await call(refresh, MEDIA, { offers: [3] })).status).toBe(200);
    const [answered, other] = memory.collections.admin_alerts as { readAt: unknown }[];
    expect(answered!.readAt).toBeTruthy();
    expect(other!.readAt).toBeNull();
    // Anything but an offer's number is ignored.
    expect((await call(refresh, MEDIA, { offers: ["4", -1, 4.5] })).status).toBe(200);
    expect(other!.readAt).toBeNull();
  });

  test("refresh refuses an item not minted on this site", async () => {
    resetMemoryDb({ media: [{ _id: MEDIA, nft: { status: "available" } }] });
    expect((await call(refresh, MEDIA)).status).toBe(404);
  });

  test("history keeps only this site's final record for this token", async () => {
    seedMinted();
    const record = { hash: HASH, level: 90, status: "applied", sender: chain.admin, target: TEZOS_CONTRACTS.collection, entrypoint: "add_history", value: { token_id: "7", text: textToHex("Exhibited in Paris"), uri: textToHex("https://hussain.art") }, errors: [] };
    chain.calls = [{ ...record }];
    chain.head = 91;
    expect(await (await call(history, MEDIA, { operationHash: HASH })).json()).toMatchObject({ state: "pending" });
    chain.head = 100;
    chain.calls = [{ ...record, value: { ...record.value, token_id: "8" } }];
    expect((await call(history, MEDIA, { operationHash: HASH })).status).toBe(409);
    chain.calls = [{ ...record, sender: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb" }];
    expect((await call(history, MEDIA, { operationHash: HASH })).status).toBe(409);
    chain.calls = [record];
    expect(await (await call(history, MEDIA, { operationHash: HASH })).json()).toMatchObject({ state: "saved" });
    expect((memory.collections.media![0] as { nft: { history: unknown[] } }).nft.history).toEqual([
      expect.objectContaining({ text: "Exhibited in Paris", uri: "https://hussain.art", operationHash: HASH }),
    ]);
    expect((await call(history, MEDIA, { operationHash: "nope" })).status).toBe(400);
  });
});
