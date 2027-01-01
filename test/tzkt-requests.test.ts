import { afterEach, describe, expect, test, vi } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import {
  tzktAccountUsed,
  tzktAllOffers,
  tzktBigMapValues,
  tzktOffersFor,
  tzktOfferToken,
  tzktRecipientsOf,
  tzktTokenCounts,
  tzktTokenWords,
  tzktWalletBought,
} from "@/lib/server/tzkt";

// The TzKT requests themselves, with fetch stubbed: what is asked, and how the answers are read.

const asked: string[] = [];

function answer(body: (url: string) => unknown) {
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify(body(url)), { status: 200, headers: { "content-type": "application/json" } });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  asked.length = 0;
});

describe("past TzKT's ten requests a second", () => {
  const answers = (...statuses: number[]) =>
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify([]), { status: statuses.shift() ?? 200, headers: { "content-type": "application/json" } });
    });

  test("a refused read waits a second and asks again", async () => {
    vi.useFakeTimers();
    answers(429, 429, 200);
    const read = tzktRecipientsOf("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq").then((found) => found.size);
    await vi.advanceTimersByTimeAsync(1_000);
    const before = asked.length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await read).toBe(0);
    expect(asked.length).toBeGreaterThan(before);
  });

  test("still refused after three tries, it says so; any other refusal isn't asked again", async () => {
    vi.useFakeTimers();
    answers(429, 429, 429);
    const busy = expect(tzktTokenWords(TEZOS_CONTRACTS.collection, 0)).rejects.toThrow("TzKT answered 429.");
    await vi.advanceTimersByTimeAsync(5_000);
    await busy;
    expect(asked).toHaveLength(3);
    asked.length = 0;
    answers(500);
    await expect(tzktTokenWords(TEZOS_CONTRACTS.collection, 0)).rejects.toThrow("TzKT answered 500.");
    expect(asked).toHaveLength(1);
  });
});

describe("TzKT requests", () => {
  test("a token's own words: its name, description and tags, exactly; null while TzKT hasn't read its file", async () => {
    answer(() => [{ name: "Happy New Year", description: "One \n\nTwo", tags: ["Interactive NFT", 7], symbol: "HART" }]);
    expect(await tzktTokenWords(TEZOS_CONTRACTS.collection, 0)).toEqual({ name: "Happy New Year", description: "One \n\nTwo", tags: ["Interactive NFT"] });
    expect(asked[0]).toContain(`/v1/tokens?contract=${TEZOS_CONTRACTS.collection}&tokenId=0&select=metadata&limit=1`);
    answer(() => [{ name: "Untold" }]);
    expect(await tzktTokenWords(TEZOS_CONTRACTS.collection, 1)).toEqual({ name: "Untold", description: "", tags: [] });
    for (const body of [[], [null], [{}], {}]) {
      answer(() => body);
      expect(await tzktTokenWords(TEZOS_CONTRACTS.collection, 2)).toBeNull();
    }
  });

  test("the offers holding tez on artworks (NFT3i): one artwork with value.token_id=, several with .in; unknown entries skipped", async () => {
    const value = (token: string) => ({ amount: "2000000", expiry: "2026-12-28T10:00:00Z", maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", token_id: token });
    answer(() => [{ key: "3", value: value("4") }, { key: "x", value: value("4") }, { key: "5", value: value("9") }]);
    const one = await tzktOffersFor([4]);
    expect(asked[0]).toContain(`/contracts/${TEZOS_CONTRACTS.offers}/bigmaps/offers/keys?active=true`);
    expect(asked[0]).toMatch(/&value\.token_id=4$/);
    expect(one.get(4)?.map((offer) => offer.id)).toEqual([3]);
    const several = await tzktOffersFor([4, 9, 4]);
    expect(asked[1]).toMatch(/&value\.token_id\.in=4,9$/);
    expect(several.get(9)?.map((offer) => offer.id)).toEqual([5]);
  });

  test("every offer holding tez, on any artwork, in one request", async () => {
    const value = (token: string) => ({ amount: "2000000", expiry: "2026-12-28T10:00:00Z", maker: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", token_id: token });
    answer(() => [{ key: "3", value: value("4") }, { key: "5", value: value("9") }, { key: "7", value: value("4") }]);
    const all = await tzktAllOffers();
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toContain("token_id");
    expect([...all].map(([token, offers]) => [token, offers.map((offer) => offer.id)])).toEqual([[4, [3, 7]], [9, [5]]]);
  });

  test("a 404 for the offers map is never read as no offers: the guards wait", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    await expect(tzktOffersFor([4])).rejects.toThrow("TzKT doesn't know the offers contract.");
    await expect(tzktAllOffers()).rejects.toThrow("TzKT doesn't know the offers contract.");
  });

  test("an ended offer's artwork, from the removed key's last value", async () => {
    answer(() => ({ active: false, value: { token_id: "4" } }));
    expect(await tzktOfferToken(7)).toBe(4);
    expect(asked[0]).toContain("/bigmaps/offers/keys/7");
  });

  test("a lone big-map key is asked with key= (TzKT refuses a key.in list of one); several with key.in", async () => {
    answer(() => [{ key: "4", value: { cap: "10" } }]);
    expect(await tzktBigMapValues("KT1x", "editions", ["4"])).toEqual(new Map([["4", { cap: "10" }]]));
    expect(asked[0]).toMatch(/&key=4$/);
    await tzktBigMapValues("KT1x", "editions", ["4", "5"]);
    expect(asked[1]).toMatch(/&key\.in=4,5$/);
    // The last batch of 101 keys is a list of one.
    await tzktBigMapValues("KT1x", "editions", Array.from({ length: 101 }, (_, i) => String(i)));
    expect(asked[3]).toMatch(/&key=100$/);
  });

  test("holders and burned copies per token; a token TzKT doesn't list has neither", async () => {
    answer(() => [{ tokenId: "4", holdersCount: 2, totalBurned: "3" }]);
    expect(await tzktTokenCounts("KT1x", ["4", "5"])).toEqual(
      new Map([
        ["4", { holders: 2, burned: 3 }],
        ["5", { holders: 0, burned: 0 }],
      ])
    );
    expect(asked[0]).toContain("select=tokenId,holdersCount,totalBurned");
  });

  test("the addresses a wallet has sent tez or tokens to, from both lists", async () => {
    answer((url) => (url.includes("/tokens/transfers") ? [{ address: "tz1b" }, null] : [{ address: "KT1a" }, { address: "tz1b" }, {}]));
    expect(await tzktRecipientsOf("tz1me")).toEqual(new Set(["KT1a", "tz1b"]));
    expect(asked.some((url) => url.includes("sender=tz1me"))).toBe(true);
    expect(asked.some((url) => url.includes("from=tz1me"))).toBe(true);
  });

  test("what a wallet has bought, by token id: the sale's bought map filtered by buyer; anything else in the answer is dropped", async () => {
    const W = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    answer(() => [
      { key: { token_id: "4", buyer: W }, value: "3" },
      { key: { token_id: "5", buyer: W }, value: "1" },
      { key: { token_id: "6", buyer: "tz1other" }, value: "9" },
      { key: { token_id: "x", buyer: W }, value: "2" },
      { key: { token_id: "7", buyer: W }, value: "-1" },
      { key: "4", value: "2" },
    ]);
    expect(await tzktWalletBought(W)).toEqual(new Map([["4", 3], ["5", 1]]));
    expect(asked[0]).toContain(`/v1/contracts/${TEZOS_CONTRACTS.sale}/bigmaps/bought/keys?active=true`);
    expect(asked[0]).toMatch(new RegExp(`&key\\.buyer=${W}$`));
  });

  test("an address TzKT calls empty has never been used", async () => {
    answer(() => ({ type: "empty" }));
    expect(await tzktAccountUsed("tz1new")).toBe(false);
    answer(() => ({ type: "user" }));
    expect(await tzktAccountUsed("tz1old")).toBe(true);
  });
});
