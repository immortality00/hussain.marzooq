import { afterEach, describe, expect, test, vi } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { objktEventsAfter, objktNewestEventId } from "@/lib/server/objkt";
import { tzktMarketOfferCalls, tzktMarketOffers, tzktRoyaltiesPaid, tzktWrappedFunds } from "@/lib/server/tzkt-market";

// What the site asks TzKT and objkt's index about offers and sales on objkt (NFT3k), and how it reads the answers.

const { objktMarketplace, wrappedTez, payout, collection } = TEZOS_CONTRACTS;
let asked: { url: URL; body: string }[] = [];
function answers(body: unknown, init: ResponseInit = { headers: { "tzkt-level": "1000" } }) {
  asked = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, request?: RequestInit) => {
      asked.push({ url: new URL(String(url)), body: String(request?.body ?? "") });
      return Response.json(body, init);
    })
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TzKT", () => {
  test("the calls that made offers, after the last one read or since a time, with the entry each added", async () => {
    const value = { amount: "5" };
    answers([
      { id: 5, level: 900, diffs: [{ path: "ledger", action: "add_key" }, { path: "offers", action: "add_key", content: { key: "119", value } }] },
      { id: 6, level: 901, diffs: null },
    ]);
    expect(await tzktMarketOfferCalls({ after: 4 }, 100)).toEqual({
      calls: [{ id: 5, level: 900, key: "119", value }, { id: 6, level: 901, key: undefined, value: undefined }],
      head: 1000,
    });
    const query = Object.fromEntries(asked[0]!.url.searchParams);
    expect(query).toMatchObject({ target: objktMarketplace, entrypoint: "offer", status: "applied", "id.gt": "4", "sort.asc": "id", limit: "100" });
    await tzktMarketOfferCalls({ since: "2026-12-25T00:00:00Z" }, 100);
    expect(asked[1]!.url.searchParams.get("timestamp.ge")).toBe("2026-12-25T00:00:00Z");
    answers({ code: 500 });
    await expect(tzktMarketOfferCalls({ after: 4 }, 100)).rejects.toThrow("TzKT");
  });

  test("offers and wallets' oXTZ from the contracts themselves; an odd answer is a failure, never none", async () => {
    answers([{ key: "119", value: { amount: "5" } }]);
    expect(await tzktMarketOffers([119, 120])).toEqual(new Map([[119, { amount: "5" }]]));
    expect(asked[0]!.url.pathname).toContain(`${objktMarketplace}/bigmaps/offers/keys`);
    const huge = "9".repeat(40);
    answers([
      { key: "tz1a", value: { balance: "5000000", approvals: { [objktMarketplace]: huge } } },
      { key: "tz1b", value: { balance: "5000000", approvals: { [objktMarketplace]: "1" } } },
      { key: "tz1c", value: { balance: "5000000", approvals: null } },
    ]);
    expect(await tzktWrappedFunds(["tz1a", "tz1b", "tz1c", "tz1a"])).toEqual(new Map([["tz1a", 5_000_000], ["tz1b", 1], ["tz1c", 0]]));
    expect(asked[0]!.url.pathname).toContain(`${wrappedTez}/bigmaps/ledger/keys`);
    answers({ error: "busy" });
    await expect(tzktMarketOffers([119, 120])).rejects.toThrow();
  });

  test("a sale's royalty: what its operation really paid the payout contract; an unknown operation isn't none", async () => {
    const transfer = (to: string, value: string, status = "applied") => ({ status, target: { address: wrappedTez }, amount: 0, parameter: { entrypoint: "transfer", value: { from: "x", to, value } } });
    answers([
      { status: "applied", target: { address: payout }, amount: 300_000, parameter: null },
      { status: "applied", target: { address: "tz1seller" }, amount: 2_000_000 },
      transfer(payout, "500000"),
      transfer("tz1seller", "4250000"),
      transfer(payout, "7", "backtracked"),
    ]);
    expect(await tzktRoyaltiesPaid("opHash")).toEqual({ tezMutez: 300_000, wrappedMutez: 500_000 });
    answers([]);
    await expect(tzktRoyaltiesPaid("opHash")).rejects.toThrow("TzKT");
  });
});

describe("objkt's index", () => {
  const row = {
    id: 77,
    marketplace_event_type: "offer_accept",
    event_type: null,
    price: 5_000_000,
    price_xtz: 5_000_000,
    amount: 1,
    timestamp: "2026-12-29T10:00:00+00:00",
    ophash: "opSale",
    creator_address: "tz1seller",
    recipient_address: "tz1buyer",
    marketplace: { group: "objktcom" },
    currency: { symbol: "oXTZ" },
    token: { token_id: "4" },
  };

  test("the collection's events after the last one, oldest first, and the newest to start from", async () => {
    answers({ data: { event: [row, { ...row, id: null }] } }, {});
    expect(await objktEventsAfter(70)).toEqual([expect.objectContaining({ id: 77, tokenId: "4", type: "offer_accept", from: "tz1seller", to: "tz1buyer", wrapped: true, hash: "opSale" })]);
    expect(asked[0]!.body).toContain(collection);
    expect(asked[0]!.body).toContain('"after":70');
    expect(await objktNewestEventId()).toBe(77);
    answers({ data: { event: [] } }, {});
    expect(await objktNewestEventId()).toBe(0);
  });
});
