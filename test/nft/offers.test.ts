import { describe, expect, test } from "vitest";
import {
  acceptHeldCall,
  acceptOfferCalls,
  declineOffersCall,
  offerCall,
  pauseAllCalls,
  returnExpiredCall,
  setRoyaltyCall,
  withdrawOfferCall,
} from "@/lib/nft/contract-calls";
import { chainFailure, SiteRefusal } from "@/lib/nft/contract-errors";
import {
  canAcceptHeld,
  holderShare,
  isExpired,
  newestFirst,
  offerAmountRefusal,
  offerExpiry,
  offersClosed,
  offersHoldingText,
  offerTokenOf,
  parseOffer,
  royaltyBps,
} from "@/lib/nft/offers";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ChainEdition } from "@/lib/nft/token-state";

// Offers (NFT3i): the offers contract's big map as TzKT gives it, the calls the window and the admin send, and the
// rules both read.

const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const HOLDER = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const { collection, offers, sale } = TEZOS_CONTRACTS;
const edition = (over: Partial<ChainEdition> = {}): ChainEdition => ({
  cap: 5,
  minted: 5,
  sold: 2,
  closed: false,
  mintEnd: null,
  floorMutez: 1_000_000,
  retired: false,
  historyCount: 0,
  commercialFloorMutez: null,
  commercial: false,
  ...over,
});

describe("reading offers", () => {
  test("an entry of the big map, or null for anything else", () => {
    const value = { amount: "2500000", expiry: "2026-12-28T10:00:00Z", maker: MAKER, token_id: "4" };
    expect(parseOffer("7", value)).toEqual({ id: 7, maker: MAKER, amountMutez: 2_500_000, expiry: "2026-12-28T10:00:00Z" });
    expect(offerTokenOf(value)).toBe(4);
    for (const [key, broken] of [
      ["x", value],
      ["7", { ...value, amount: "0" }],
      ["7", { ...value, amount: 5 }],
      ["7", { ...value, maker: null }],
      ["7", { ...value, expiry: "soon" }],
      ["7", null],
    ] as const) {
      expect(parseOffer(key, broken)).toBeNull();
    }
    expect(offerTokenOf({ token_id: 4 })).toBeNull();
  });

  test("newest first; expired from its expiry on", () => {
    const at = (id: number) => ({ id, maker: MAKER, amountMutez: 1, expiry: "2026-12-21T10:00:00Z" });
    expect(newestFirst([at(1), at(3), at(2)]).map((offer) => offer.id)).toEqual([3, 2, 1]);
    expect(isExpired(at(1), new Date("2026-12-21T09:59:59Z"))).toBe(false);
    expect(isExpired(at(1), new Date("2026-12-21T10:00:00Z"))).toBe(true);
  });
});

describe("the rules", () => {
  test("an offer ends after whole days, as the contract's whole seconds", () => {
    expect(offerExpiry(7, new Date("2026-12-21T10:00:00.400Z"))).toBe("2026-12-28T10:00:00Z");
    expect(offerExpiry(1, new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01T23:30:00Z");
  });

  test("a holder's share: the royalty cut down to the whole mutez, the rest to the holder", () => {
    expect(royaltyBps(10)).toBe(1000);
    expect(royaltyBps(12.5)).toBe(1250);
    expect(holderShare(10_000_000, 1000)).toEqual({ royaltyMutez: 1_000_000, restMutez: 9_000_000 });
    expect(holderShare(7, 1000)).toEqual({ royaltyMutez: 0, restMutez: 7 });
    expect(holderShare(3_333_333, 1250)).toEqual({ royaltyMutez: 416_666, restMutez: 2_916_667 });
  });

  test("an amount at least the floor", () => {
    expect(offerAmountRefusal(null, 1_000_000)).toBe("Enter an amount.");
    expect(offerAmountRefusal(0, 1_000_000)).toBe("Enter an amount.");
    expect(offerAmountRefusal(999_999, 1_000_000)).toBe("The lowest offer for this artwork is 1 XTZ.");
    expect(offerAmountRefusal(1_000_000, 1_000_000)).toBeNull();
  });

  test("Hussain accepts for a held copy while one is left, or an open edition runs", () => {
    const now = new Date("2026-12-21T10:00:00Z");
    expect(canAcceptHeld(edition(), now)).toBe(true);
    expect(canAcceptHeld(edition({ sold: 5 }), now)).toBe(false);
    expect(canAcceptHeld(edition({ closed: true }), now)).toBe(false);
    expect(canAcceptHeld(edition({ retired: true }), now)).toBe(false);
    expect(canAcceptHeld(edition({ cap: null, mintEnd: "2026-12-22T00:00:00Z" }), now)).toBe(true);
    expect(canAcceptHeld(edition({ cap: null, mintEnd: "2026-12-21T10:00:00Z" }), now)).toBe(false);
    expect(canAcceptHeld(null, now)).toBe(false);
  });

  test("what stops Close, Retire, Burn and Delete, in words", () => {
    expect(offersHoldingText(0)).toBeNull();
    expect(offersHoldingText(1)).toBe(
      "An offer on it still holds its maker's tez: accept or decline it first, or wait until it is withdrawn or returned."
    );
    expect(offersHoldingText(2, "“Muse”")).toBe(
      "2 offers on “Muse” still hold their makers' tez: accept or decline them first, or wait until they are withdrawn or returned."
    );
    // The site's own refusal is never read as a cancel in the wallet, though it says "decline".
    expect(chainFailure(new SiteRefusal(offersHoldingText(1)!))).toEqual({ cancelled: false, text: offersHoldingText(1) });
  });
});

describe("whether an offer can be made", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const of = (over: Partial<ChainEdition>): ChainEdition => ({
    cap: 5,
    minted: 5,
    sold: 0,
    closed: false,
    mintEnd: null,
    floorMutez: 1_000_000,
    retired: false,
    historyCount: 0,
    commercialFloorMutez: null,
    commercial: false,
    ...over,
  });

  test("while the collection holds a copy, or any collector does", () => {
    expect(offersClosed(of({}), 0, now)).toBe(false);
    expect(offersClosed(of({ sold: 5 }), 0, now)).toBe(false);
    expect(offersClosed(of({ sold: 2, closed: true }), 1, now)).toBe(false);
    // An open edition past its end: its collectors' copies.
    expect(offersClosed(of({ cap: null, sold: 3, mintEnd: "2026-12-20T10:00:00Z" }), 0, now)).toBe(false);
  });

  test("never once it is retired, unread, or no copy is left to hand over", () => {
    expect(offersClosed(null, 0, now)).toBe(true);
    expect(offersClosed(of({ retired: true }), 0, now)).toBe(true);
    expect(offersClosed(of({ closed: true }), 0, now)).toBe(true);
    // Shadownet token 4: every copy sold, then burned.
    expect(offersClosed(of({ cap: 2, minted: 2, sold: 2 }), 2, now)).toBe(true);
  });
});

describe("the calls", () => {
  test("an offer carries its tez; the rest carry none", () => {
    expect(offerCall(4, "2026-12-28T10:00:00Z", 2_500_000)).toEqual({
      contract: offers,
      entrypoint: "offer",
      args: { token_id: "4", expiry: "2026-12-28T10:00:00Z" },
      amountMutez: 2_500_000,
    });
    expect(withdrawOfferCall(7)).toEqual({ contract: offers, entrypoint: "withdraw", args: "7" });
    expect(returnExpiredCall([7, 9])).toEqual({ contract: offers, entrypoint: "return_expired", args: ["7", "9"] });
    expect(declineOffersCall([7])).toEqual({ contract: offers, entrypoint: "decline", args: ["7"] });
    expect(acceptHeldCall(7)).toEqual({ contract: offers, entrypoint: "accept_held", args: "7" });
    expect(setRoyaltyCall(4, 1000)).toEqual({ contract: offers, entrypoint: "set_royalty", args: { token_id: "4", royalty: "1000" } });
  });

  test("a holder's accept adds the offers contract as operator for that token only, and removes it in the same approval", () => {
    const operator = { owner: HOLDER, operator: offers, token_id: "4" };
    expect(acceptOfferCalls(HOLDER, 4, 7)).toEqual([
      { contract: collection, entrypoint: "update_operators", args: [{ add_operator: operator }] },
      { contract: offers, entrypoint: "accept", args: "7" },
      { contract: collection, entrypoint: "update_operators", args: [{ remove_operator: operator }] },
    ]);
  });

  test("pausing all sales pauses offers in the same approval", () => {
    expect(pauseAllCalls(true)).toEqual([
      { contract: sale, entrypoint: "set_paused", args: true },
      { contract: offers, entrypoint: "set_paused", args: true },
    ]);
  });
});
