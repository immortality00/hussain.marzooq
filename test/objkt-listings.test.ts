import { afterEach, describe, expect, test, vi } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { objktActiveListings } from "@/lib/server/objkt";

// objkt's indexer lists collectors' listings on every Tezos marketplace; only those on objkt's marketplace contract
// the site knows, priced in tez, carry the ask id the site buys them by (NFT3h).

const row = (over: Record<string, unknown>) => ({
  token: { token_id: "6" },
  price_xtz: 2_500_000,
  amount_left: 3,
  seller_address: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq",
  marketplace: { group: "objktcom" },
  marketplace_contract: TEZOS_CONTRACTS.objktMarketplace,
  bigmap_key: 289,
  currency_id: 1,
  ...over,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("collectors' listings from objkt's index", () => {
  test("an ask id only for objkt's known marketplace, in tez", async () => {
    let sent = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        sent = String(init.body);
        return new Response(
          JSON.stringify({
            data: {
              listing_active: [
                row({}),
                row({ marketplace_contract: "KT1SwbTqhSKF6Pdokiu1K4Fpi17ahPPzmt1X", bigmap_key: 7 }),
                row({ currency_id: 2, bigmap_key: 8 }),
                row({ marketplace: { group: "teia" }, marketplace_contract: "KT1PHubm9HtyQEJ4BBpMTVomq6mhbfNZ9z5w", bigmap_key: 9 }),
                row({ bigmap_key: null }),
              ],
            },
          })
        );
      })
    );
    const listings = (await objktActiveListings(["6"])).get("6")!;
    expect(sent).toContain("bigmap_key");
    expect(listings.map((listing) => listing.ask)).toEqual([289, undefined, undefined, undefined, undefined]);
    expect(listings[0]).toEqual({ seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 2_500_000, editions: 3, marketplace: "objktcom", ask: 289 });
    expect(listings[1]).not.toHaveProperty("ask");
  });
});
