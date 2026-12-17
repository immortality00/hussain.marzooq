import { describe, expect, test } from "vitest";
import { chainFailure } from "@/lib/nft/contract-errors";
import { askChange, askRefusal, resaleCall, storedAsk, type ResaleAsk } from "@/lib/nft/resale";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// Buying a collector's listing through objkt's marketplace (NFT3h): the listing as the contract stores it, what the
// site refuses, and the exact call.

const SELLER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const BUYER = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const NOW = new Date("2026-12-14T12:00:00Z");

// The value of an ask in objkt v6.2's `asks` big map, as TzKT returns it (read from Shadownet, 2026-12-13).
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
  exhibition_id: null,
  referral_bonus: "500",
};
const ask = (over: Record<string, unknown> = {}) => storedAsk({ ...VALUE, ...over })!;
const ASK: ResaleAsk = { id: 289, tokenId: 6, seller: SELLER, priceMutez: 2_500_000, editions: 2 };

describe("the listing as the marketplace stores it", () => {
  test("reads token, seller, price, copies, currency, shares, condition and times", () => {
    expect(ask()).toEqual({
      contract: TEZOS_CONTRACTS.collection,
      tokenId: 6,
      seller: SELLER,
      priceMutez: 2_500_000,
      editions: 3,
      tez: true,
      shares: { [TEZOS_CONTRACTS.payout]: 1000 },
      conditional: false,
      start: null,
      expiry: null,
    });
    expect(ask({ currency: { fa2: { address: "KT1x", token_id: "0" } }, condition: { address: "KT1y", id: "00" } })).toMatchObject({
      tez: false,
      conditional: true,
    });
  });

  test("anything not in its shape reads as nothing", () => {
    for (const value of [null, "ask", [], { ...VALUE, amount: 5 }, { ...VALUE, token: null }, { ...VALUE, creator: 1 }, { ...VALUE, shares: { x: "-1" } }]) {
      expect(storedAsk(value)).toBeNull();
    }
  });
});

describe("what the site won't buy", () => {
  test("a listing it can buy", () => {
    expect(askRefusal(ask(), 6, 10, NOW)).toBeNull();
    // A royalty of 0 asks for no share.
    expect(askRefusal(ask({ shares: {} }), 6, 0, NOW)).toBeNull();
  });

  test("another artwork, sold out, another currency, a condition, no price", () => {
    expect(askRefusal(ask(), 7, 10, NOW)).toBe("This listing is for another artwork.");
    expect(askRefusal(ask({ token: { address: "KT1VtEWvWpip7Cd6Nf4ShiogVtokS4ZpPnQ5", token_id: "6" } }), 6, 10, NOW)).toBe("This listing is for another artwork.");
    expect(askRefusal(ask({ editions: "0" }), 6, 10, NOW)).toBe("This listing has sold.");
    expect(askRefusal(ask({ currency: { fa12: "KT1x" } }), 6, 10, NOW)).toBe("This listing can only be bought on objkt.");
    expect(askRefusal(ask({ condition: { address: "KT1x", id: "00" } }), 6, 10, NOW)).toBe("This listing can only be bought on objkt.");
    expect(askRefusal(ask({ amount: "0" }), 6, 10, NOW)).toBe("This listing can only be bought on objkt.");
  });

  test("not started or expired", () => {
    expect(askRefusal(ask({ start_time: "2026-12-15T00:00:00Z" }), 6, 10, NOW)).toBe("This listing hasn't started yet.");
    expect(askRefusal(ask({ start_time: "2026-12-14T11:59:00Z", expiry_time: "2026-12-14T12:00:00Z" }), 6, 10, NOW)).toBe("This listing has expired.");
    expect(askRefusal(ask({ expiry_time: "2026-12-14T12:01:00Z" }), 6, 10, NOW)).toBeNull();
  });

  test("a listing that pays the payout contract less than the artwork's royalty", () => {
    expect(askRefusal(ask({ shares: { [TEZOS_CONTRACTS.payout]: "999" } }), 6, 10, NOW)).toBe("This listing doesn't pay the artist's royalty.");
    expect(askRefusal(ask({ shares: { [SELLER]: "1000" } }), 6, 10, NOW)).toBe("This listing doesn't pay the artist's royalty.");
    expect(askRefusal(ask({ shares: { [TEZOS_CONTRACTS.payout]: "1250" } }), 6, 12.5, NOW)).toBeNull();
  });
});

describe("before the wallet opens", () => {
  test("a new price or fewer copies is said; nothing else", () => {
    expect(askChange({ priceMutez: 2_500_000 }, 2, ASK)).toBeNull();
    expect(askChange({ priceMutez: 2_000_000 }, 1, ASK)).toBe("The listing's price is now 2.5 XTZ.");
    expect(askChange({ priceMutez: 2_500_000 }, 3, ASK)).toBe("Only 2 copies are left in this listing.");
    expect(askChange({ priceMutez: 2_500_000 }, 2, { ...ASK, editions: 1 })).toBe("Only 1 copy is left in this listing.");
  });

  test("the call: the ask, the copies, exactly the price per copy, the payout contract as referrer", () => {
    expect(resaleCall(ASK, 2, BUYER)).toEqual({
      contract: TEZOS_CONTRACTS.objktMarketplace,
      entrypoint: "fulfill_ask",
      args: { ask_id: "289", amount: "2", proxy_for: null, condition_extra: null, referrers: { [TEZOS_CONTRACTS.payout]: "10000" } },
      amountMutez: 5_000_000,
    });
  });

  test("the seller can't buy their own listing; the copies stay within the listing", () => {
    expect(() => resaleCall(ASK, 1, SELLER)).toThrow("This is your own listing.");
    for (const quantity of [0, 3, 1.5, Number.NaN]) expect(() => resaleCall(ASK, quantity, BUYER)).toThrow("That number of copies can't be bought.");
  });
});

describe("the marketplace's refusals, in a buyer's words", () => {
  const refused = (code: string) => ({ name: "TezosOperationError", message: code, errors: [{ id: "proto.michelson_v1.script_rejected", with: { string: code } }] });

  test("objkt's codes and the seller's copy", () => {
    expect(chainFailure(refused("M_ITEM_NO_EXIST"), "resale").text).toBe("This listing has sold or been taken down.");
    expect(chainFailure(refused("M_TEZ_AMOUNT_MISMATCH"), "resale").text).toBe("The listing's price has just changed.");
    expect(chainFailure(refused("M_EXPIRED"), "resale").text).toBe("This listing has expired.");
    expect(chainFailure(refused("M_NOT_STARTED"), "resale").text).toBe("This listing hasn't started yet.");
    expect(chainFailure(refused("M_NO_SELF_FULFILL"), "resale").text).toBe("This is your own listing.");
    expect(chainFailure(refused("FA2_INSUFFICIENT_BALANCE"), "resale").text).toBe("The seller no longer holds that many copies.");
    expect(chainFailure(refused("FA2_NOT_OPERATOR"), "resale").text).toBe("The seller no longer lets objkt sell it.");
    // An ask the marketplace doesn't hold: its lookup fails with the bare number 625.
    const gone = { name: "TezosOperationError", message: "(temporary) proto.026-PtUSHuai.michelson_v1.script_rejected", errors: [{ id: "proto.026-PtUSHuai.michelson_v1.script_rejected", with: { int: "625" } }] };
    expect(chainFailure(gone, "resale").text).toBe("This listing has sold or been taken down.");
  });

  test("the same codes keep their own words elsewhere; a sale's code reads as before", () => {
    expect(chainFailure(refused("FA2_INSUFFICIENT_BALANCE"), "collector").text).toBe("This wallet doesn't hold that many copies.");
    expect(chainFailure(refused("NOT_STARTED"), "resale").text).toBe("This sale hasn't started yet.");
    expect(chainFailure(refused("BAD_RECIPIENT"), "resale").text).toBe("This wallet can't receive the artwork.");
    expect(chainFailure(new Error("This listing has sold or been taken down."), "resale").text).toBe("This listing has sold or been taken down.");
  });
});
