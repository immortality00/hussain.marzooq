import { describe, expect, test } from "vitest";
import {
  acceptableOffers,
  keptMarketOffers,
  listedOffers,
  marketOfferOf,
  marketOfferRefusal,
  objktOffer,
  royaltyBpsOf,
  siteOffer,
  storedMarketOffer,
  type MarketOffer,
} from "@/lib/nft/market-offers";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// Offers collectors make on objkt (NFT3k): read from its marketplace as TzKT gives it, which of them the site takes,
// and what a holder receives.

const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const HOLDER = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const NOW = new Date("2026-12-29T12:00:00Z");
// Shadownet offer 119, as the chain holds one.
const VALUE = {
  token: { address: TEZOS_CONTRACTS.collection, token_id: "4" },
  amount: "5000000",
  shares: { [TEZOS_CONTRACTS.payout]: "1000" },
  target: null,
  creator: MAKER,
  currency: { fa12: TEZOS_CONTRACTS.wrappedTez },
  condition: null,
  referrers: {},
  expiry_time: null,
  platform_fee: "500",
};
const read = (over: Record<string, unknown> = {}) => storedMarketOffer("119", { ...VALUE, ...over });
const refusal = (over: Record<string, unknown>, artwork = {}) =>
  marketOfferRefusal(read(over)!, { tokenId: 4, royaltyBps: 1000, floorMutez: 1_000_000, ...artwork }, NOW);

describe("an offer as objkt's marketplace stores it", () => {
  test("in oXTZ, in tez, with an end or none, for one artwork or any", () => {
    expect(read()).toEqual({
      id: 119,
      contract: TEZOS_CONTRACTS.collection,
      tokenId: 4,
      maker: MAKER,
      amountMutez: 5_000_000,
      currency: "oXTZ",
      shares: { [TEZOS_CONTRACTS.payout]: 1000 },
      fee: 500,
      special: false,
      expiry: null,
    });
    expect(read({ currency: { tez: {} }, expiry_time: "2027-01-05T10:00:00Z" })).toMatchObject({ currency: "XTZ", expiry: "2027-01-05T10:00:00Z" });
    expect(read({ token: { address: TEZOS_CONTRACTS.collection, token_id: null } })?.tokenId).toBeNull();
    expect(read({ currency: { fa12: "KT1Other" } })?.currency).toBeNull();
    expect(read({ currency: { fa2: { address: TEZOS_CONTRACTS.wrappedTez, id: "0" } } })?.currency).toBeNull();
  });

  test("anything not in its shape is no offer", () => {
    for (const value of [null, undefined, "x", [], {}, { ...VALUE, amount: "-5" }, { ...VALUE, amount: 5 }, { ...VALUE, amount: "9".repeat(16) }]) {
      expect(storedMarketOffer("119", value)).toBeNull();
    }
    for (const over of [{ creator: 1 }, { token: null }, { token: { address: 1 } }, { shares: { a: "x" } }, { expiry_time: "soon" }, { platform_fee: null }]) {
      expect(read(over)).toBeNull();
    }
    expect(read({ token: { address: TEZOS_CONTRACTS.collection, token_id: { $gt: 0 } } })).toBeNull();
    expect(storedMarketOffer({}, VALUE)).toBeNull();
  });
});

describe("which the site takes", () => {
  test("one that pays the artist's royalty, at the artwork's lowest price or more", () => {
    expect(refusal({})).toBeNull();
    expect(refusal({ amount: "1000000" })).toBeNull();
    expect(refusal({ amount: "999999" })).toBe("This offer is below the artwork's lowest price.");
    expect(refusal({ shares: {} })).toBe("This offer doesn't pay the artist's royalty.");
    expect(refusal({ shares: { [TEZOS_CONTRACTS.payout]: "999" } })).toBe("This offer doesn't pay the artist's royalty.");
    expect(refusal({ amount: "0" }, { floorMutez: 0 })).toBe("This offer is below the artwork's lowest price.");
  });

  test("not one for another artwork or collection, ended, or on terms only objkt can settle", () => {
    expect(refusal({ token: { address: TEZOS_CONTRACTS.collection, token_id: "5" } })).toBe("This offer is for another artwork.");
    expect(refusal({ token: { address: "KT1Other", token_id: "4" } })).toBe("This offer is for another artwork.");
    expect(refusal({ token: { address: TEZOS_CONTRACTS.collection, token_id: null } })).toBe("This offer is for another artwork.");
    expect(refusal({ expiry_time: "2026-12-29T12:00:00Z" })).toBe("This offer has expired.");
    for (const over of [
      { currency: { fa12: "KT1Other" } },
      { condition: { x: 1 } },
      { target: HOLDER },
      { referrers: { [HOLDER]: "100" } },
      { shares: { [TEZOS_CONTRACTS.payout]: "1000", [HOLDER]: "100" } },
      { platform_fee: "9000" },
    ]) {
      expect(refusal(over)).toBe("This offer can only be accepted on objkt.");
    }
  });
});

describe("what the site keeps and shows", () => {
  const offer = marketOfferOf(read()!);

  test("kept whole, or not at all", () => {
    expect(offer).toEqual({ id: 119, maker: MAKER, amountMutez: 5_000_000, currency: "oXTZ", expiry: null, royalty: 1000, fee: 500 });
    const spoilt = [{ ...offer, id: "119" }, { ...offer, currency: "USD" }, { ...offer, expiry: 5 }, { ...offer, fee: -1 }, null, "x"];
    expect(keptMarketOffers([offer, ...spoilt])).toEqual([offer]);
    expect(keptMarketOffers(undefined)).toEqual([]);
  });

  test("the shares as the marketplace pays them: 5 oXTZ is 4.25, 0.5 and 0.25; odd amounts cut down for the others", () => {
    expect(objktOffer(offer).share).toEqual({ restMutez: 4_250_000, royaltyMutez: 500_000, feeMutez: 250_000 });
    expect(objktOffer({ ...offer, amountMutez: 1_000_009 }).share).toEqual({ restMutez: 850_009, royaltyMutez: 100_000, feeMutez: 50_000 });
    expect(royaltyBpsOf(10)).toBe(1000);
    expect(royaltyBpsOf(undefined)).toBe(0);
  });

  test("both kinds side by side, highest first, one number on both kept apart; a holder sees what pays most first", () => {
    const mine = { id: 119, maker: MAKER, amountMutez: 4_800_000, expiry: "2027-01-01T00:00:00Z" };
    const list = listedOffers([mine], 1000, [offer]);
    expect(list.map((entry) => entry.key)).toEqual(["objkt:119", "site:119"]);
    // 4.8 without objkt's fee pays 4.32, more than 5 with it.
    expect(acceptableOffers(list, HOLDER, { salesPaused: false }, NOW).map((entry) => entry.key)).toEqual(["site:119", "objkt:119"]);
    expect(acceptableOffers(list, HOLDER, { salesPaused: true }, NOW).map((entry) => entry.key)).toEqual(["objkt:119"]);
    expect(acceptableOffers(list, MAKER, { salesPaused: false }, NOW)).toEqual([]);
    expect(acceptableOffers(list, HOLDER, { salesPaused: false }, new Date("2027-02-01T00:00:00Z")).map((entry) => entry.key)).toEqual(["objkt:119"]);
    // His own contract can't pay out an artwork whose royalty isn't recorded; objkt can.
    expect(acceptableOffers(listedOffers([mine], null, [offer]), HOLDER, { salesPaused: false }, NOW).map((entry) => entry.key)).toEqual(["objkt:119"]);
    const equal: MarketOffer = { ...offer, amountMutez: mine.amountMutez };
    expect(listedOffers([mine], 1000, [equal]).map((entry) => entry.on)).toEqual(["site", "objkt"]);
    expect(siteOffer(mine, 1000).share).toEqual({ restMutez: 4_320_000, royaltyMutez: 480_000, feeMutez: 0 });
  });
});
