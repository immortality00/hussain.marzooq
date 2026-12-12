import { afterEach, describe, expect, test, vi } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { tzktAccountUsed, tzktBigMapValues, tzktRecipientsOf, tzktTokenCounts, tzktWalletBought } from "@/lib/server/tzkt";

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
  asked.length = 0;
});

describe("TzKT requests", () => {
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
