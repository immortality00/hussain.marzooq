import { describe, expect, test } from "vitest";
import {
  buyRefusal,
  limitReached,
  lineRefusal,
  lineTotalMutez,
  priceText,
  purchaseCalls,
  purchaseTerms,
  rightsCall,
  statusRefusal,
  termsChange,
  walletLimitText,
  type PurchaseTerms,
} from "@/lib/nft/purchase";
import type { ChainEdition, ChainSale, TokenChainState } from "@/lib/nft/token-state";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

const NOW = new Date("2026-11-30T12:00:00Z");
const BUYER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";

const edition = (over: Partial<ChainEdition> = {}): ChainEdition => ({
  cap: 25,
  minted: 25,
  sold: 7,
  closed: false,
  mintEnd: null,
  floorMutez: 1_000_000,
  retired: false,
  historyCount: 0,
  commercialFloorMutez: null,
  commercial: false,
  ...over,
});
const sale = (over: Partial<ChainSale> = {}): ChainSale => ({
  priceMutez: 2_500_000,
  start: "2026-11-30T10:00:00Z",
  end: null,
  maxPerWallet: 3,
  paused: false,
  ...over,
});
const state = (over: Partial<TokenChainState> = {}): TokenChainState => ({
  tokenId: 4,
  edition: edition(),
  sale: sale(),
  commercialPriceMutez: null,
  salesPaused: false,
  readAt: NOW.toISOString(),
  ...over,
});
const terms = (over: Partial<TokenChainState> = {}) => purchaseTerms(state(over), NOW);
/** The terms for a wallet that has already bought `bought` copies of the artwork. */
const boughtTerms = (bought: number, over: Partial<TokenChainState> = {}) => purchaseTerms(state(over), NOW, bought);
const single = (over: Partial<ChainEdition> = {}) => edition({ cap: 1, minted: 1, sold: 0, commercialFloorMutez: 2_000_000, ...over });

describe("purchaseTerms", () => {
  test("a listed edition: its price, and up to the listing's limit per wallet", () => {
    expect(terms()).toEqual({
      tokenId: 4,
      status: "available",
      priceMutez: 2_500_000,
      maxQuantity: 3,
      perWallet: 3,
      bought: null,
      left: 18,
      commercialPriceMutez: null,
      rightsPriceMutez: null,
      start: "2026-11-30T10:00:00Z",
      end: null,
    });
  });

  test("a known wallet may collect what is left of its limit, over all its purchases", () => {
    expect(boughtTerms(0)).toMatchObject({ maxQuantity: 3, bought: 0 });
    expect(boughtTerms(1)).toMatchObject({ maxQuantity: 2, bought: 1 });
    expect(boughtTerms(3)).toMatchObject({ maxQuantity: 0, status: "available" });
    expect(limitReached(boughtTerms(3))).toBe(true);
    expect(limitReached(boughtTerms(2))).toBe(false);
    expect(limitReached(terms())).toBe(false);
    // A limit lowered below what the wallet bought: nothing more, never a negative count.
    expect(boughtTerms(5)).toMatchObject({ maxQuantity: 0 });
    // The copies left still bound it.
    expect(boughtTerms(1, { edition: edition({ sold: 24 }) }).maxQuantity).toBe(1);
  });

  test("the limit as the Buy panel shows it", () => {
    expect(walletLimitText(terms())).toBe("Up to 3 per wallet.");
    expect(walletLimitText(boughtTerms(0))).toBe("Up to 3 per wallet.");
    expect(walletLimitText(boughtTerms(1))).toBe("You can collect 2 more.");
    expect(walletLimitText(boughtTerms(3))).toBe("This wallet has collected its limit of 3.");
    expect(walletLimitText(terms({ sale: sale({ maxPerWallet: 1 }) }))).toBe("One per wallet.");
    expect(walletLimitText(boughtTerms(1, { sale: sale({ maxPerWallet: 1 }) }))).toBe("One per wallet, and this wallet has collected it.");
    // A single copy, or one left: one is all there is. Not for sale: nothing.
    expect(walletLimitText(terms({ edition: single(), sale: sale({ maxPerWallet: 1 }) }))).toBeNull();
    expect(walletLimitText(terms({ edition: edition({ sold: 24 }) }))).toBeNull();
    expect(walletLimitText(terms({ sale: sale({ paused: true }) }))).toBeNull();
  });

  test("never more copies than are left", () => {
    expect(terms({ edition: edition({ sold: 24 }) }).maxQuantity).toBe(1);
    expect(terms({ edition: edition({ cap: null, mintEnd: "2026-12-30T00:00:00Z" }) }).maxQuantity).toBe(3);
  });

  test("nothing can be bought while it isn't available; a listing not started yet still shows its price", () => {
    for (const [over, status] of [
      [{ edition: edition({ sold: 25 }) }, "sold-out"],
      [{ sale: sale({ paused: true }) }, "paused"],
      [{ salesPaused: true }, "paused"],
      [{ sale: null }, "not-listed"],
      [{ sale: sale({ end: "2026-11-30T11:00:00Z" }) }, "ended"],
      [{ edition: edition({ retired: true }) }, "retired"],
      [{ edition: edition({ closed: true }) }, "ended"],
    ] as const) {
      expect(terms(over)).toMatchObject({ status, maxQuantity: 0, priceMutez: null });
    }
    expect(terms({ sale: sale({ start: "2026-11-30T13:00:00Z" }) })).toMatchObject({ status: "scheduled", maxQuantity: 0, priceMutez: 2_500_000 });
  });

  test("the end is the earlier of the listing's and the edition's", () => {
    expect(terms({ sale: sale({ end: "2026-12-05T00:00:00Z" }), edition: edition({ mintEnd: "2026-12-02T00:00:00Z" }) }).end).toBe("2026-12-02T00:00:00Z");
    expect(terms({ sale: sale({ end: "2026-12-01T00:00:00Z" }), edition: edition({ mintEnd: "2026-12-02T00:00:00Z" }) }).end).toBe("2026-12-01T00:00:00Z");
  });

  test("a 1/1's commercial rights: with the copy while it's for sale, for its holder once sold", () => {
    expect(terms({ edition: single(), sale: sale({ maxPerWallet: 1 }), commercialPriceMutez: 5_000_000 })).toMatchObject({
      maxQuantity: 1,
      commercialPriceMutez: 5_000_000,
      rightsPriceMutez: null,
    });
    expect(terms({ edition: single({ sold: 1 }), commercialPriceMutez: 5_000_000 })).toMatchObject({
      status: "sold-out",
      commercialPriceMutez: null,
      rightsPriceMutez: 5_000_000,
    });
    // Already sold, not offered, unpriced, or every sale paused: no rights on sale.
    expect(terms({ edition: single({ sold: 1, commercial: true }), commercialPriceMutez: 5_000_000 }).rightsPriceMutez).toBeNull();
    expect(terms({ edition: single({ sold: 1, commercialFloorMutez: null }), commercialPriceMutez: 5_000_000 }).rightsPriceMutez).toBeNull();
    expect(terms({ edition: single({ sold: 1 }) }).rightsPriceMutez).toBeNull();
    expect(terms({ edition: single({ sold: 1 }), commercialPriceMutez: 5_000_000, salesPaused: true }).rightsPriceMutez).toBeNull();
  });
});

describe("amounts and words", () => {
  test("prices are exact tez with their code; a free artwork's 1 mutez is Free", () => {
    expect(priceText(2_500_000)).toBe("2.5 XTZ");
    expect(priceText(1)).toBe("Free");
    expect(priceText(1_000_001)).toBe("1.000001 XTZ");
  });

  test("a line's total: the copies, and the rights when chosen", () => {
    const offered = terms({ edition: single(), sale: sale({ maxPerWallet: 1 }), commercialPriceMutez: 5_000_000 });
    expect(lineTotalMutez({ tokenId: 4, quantity: 3, commercial: false }, terms())).toBe(7_500_000);
    expect(lineTotalMutez({ tokenId: 4, quantity: 1, commercial: true }, offered)).toBe(7_500_000);
    expect(lineTotalMutez({ tokenId: 4, quantity: 1, commercial: true }, terms())).toBeNull();
    expect(lineTotalMutez({ tokenId: 4, quantity: 1, commercial: false }, terms({ sale: null }))).toBeNull();
  });

  test("why a line can't be sent", () => {
    expect(lineRefusal({ tokenId: 4, quantity: 3, commercial: false }, terms())).toBeNull();
    expect(lineRefusal({ tokenId: 4, quantity: 4, commercial: false }, terms())).toBe("Up to 3 per wallet.");
    expect(lineRefusal({ tokenId: 4, quantity: 0, commercial: false }, terms())).toBe("Up to 3 per wallet.");
    expect(lineRefusal({ tokenId: 4, quantity: 2, commercial: false }, terms({ sale: sale({ maxPerWallet: 1 }) }))).toBe("One per wallet.");
    expect(lineRefusal({ tokenId: 4, quantity: 3, commercial: false }, boughtTerms(1))).toBe("This wallet can collect 2 more.");
    expect(lineRefusal({ tokenId: 4, quantity: 1, commercial: false }, boughtTerms(3))).toBe("This wallet has collected its limit of 3.");
    expect(lineRefusal({ tokenId: 4, quantity: 2, commercial: false }, terms({ edition: edition({ sold: 24 }) }))).toBe("Only 1 copy left.");
    expect(lineRefusal({ tokenId: 4, quantity: 1, commercial: true }, terms())).toBe("Its commercial rights aren't on sale right now.");
    expect(lineRefusal({ tokenId: 4, quantity: 1, commercial: false }, terms({ sale: sale({ paused: true }) }))).toBe("This sale is paused.");
  });

  test("why it can't be bought at all: the sale's state first, then the wallet's limit", () => {
    expect(buyRefusal(terms())).toBeNull();
    expect(buyRefusal(boughtTerms(2))).toBeNull();
    expect(buyRefusal(boughtTerms(3))).toBe("This wallet has collected its limit of 3.");
    expect(buyRefusal(boughtTerms(3, { sale: sale({ paused: true }) }))).toBe("This sale is paused.");
  });

  test("every status a collector can meet has its words", () => {
    expect(statusRefusal("available")).toBeNull();
    for (const status of ["sold-out", "ended", "paused", "scheduled", "not-listed", "retired"] as const) {
      expect(statusRefusal(status)).toMatch(/\.$/);
    }
  });
});

describe("termsChange", () => {
  const line = { tokenId: 4, quantity: 2, commercial: false };
  const seen = terms();

  test("nothing changed: buy as chosen", () => {
    expect(termsChange(line, seen, terms())).toBeNull();
  });

  test("names what moved since the page showed it", () => {
    expect(termsChange(line, seen, terms({ sale: sale({ priceMutez: 3_000_000 }) }))).toBe("The price is now 3 XTZ.");
    expect(termsChange(line, seen, terms({ edition: edition({ sold: 25 }) }))).toBe("Sold out.");
    expect(termsChange(line, seen, terms({ salesPaused: true }))).toBe("This sale is paused.");
    expect(termsChange(line, seen, terms({ edition: edition({ sold: 24 }) }))).toBe("Only 1 copy left.");
    // The wallet bought more elsewhere since the page read its count (another tab, an explorer).
    expect(termsChange(line, boughtTerms(0), boughtTerms(2))).toBe("This wallet can collect 1 more.");
    expect(termsChange(line, boughtTerms(0), boughtTerms(3))).toBe("This wallet has collected its limit of 3.");
    const offered: PurchaseTerms = terms({ edition: single(), sale: sale({ maxPerWallet: 1 }), commercialPriceMutez: 5_000_000 });
    const rightsLine = { tokenId: 4, quantity: 1, commercial: true };
    expect(termsChange(rightsLine, offered, terms({ edition: single(), sale: sale({ maxPerWallet: 1 }), commercialPriceMutez: 6_000_000 }))).toBe(
      "Its commercial rights are now 6 XTZ."
    );
    expect(termsChange(rightsLine, offered, terms({ edition: single(), sale: sale({ maxPerWallet: 1 }) }))).toBe(
      "Its commercial rights aren't on sale right now."
    );
  });
});

describe("the calls", () => {
  test("one buy per line on the collection, naming the sale contract, sending exactly its total, the copies to the buyer", () => {
    expect(purchaseCalls([{ line: { tokenId: 4, quantity: 2, commercial: false }, terms: terms() }], BUYER)).toEqual([
      {
        contract: TEZOS_CONTRACTS.collection,
        entrypoint: "buy",
        args: { seller: TEZOS_CONTRACTS.sale, token_id: "4", quantity: "2", recipient: BUYER, commercial: false },
        amountMutez: 5_000_000,
      },
    ]);
    const offered = terms({ edition: single(), sale: sale({ maxPerWallet: 1 }), commercialPriceMutez: 5_000_000 });
    expect(purchaseCalls([{ line: { tokenId: 4, quantity: 1, commercial: true }, terms: offered }], BUYER)[0]).toMatchObject({
      args: { commercial: true, quantity: "1" },
      amountMutez: 7_500_000,
    });
  });

  test("a line that can't be bought never becomes a call", () => {
    expect(() => purchaseCalls([{ line: { tokenId: 4, quantity: 1, commercial: false }, terms: terms({ salesPaused: true }) }], BUYER)).toThrow(
      "This sale is paused."
    );
  });

  test("the holder's rights: exactly their price, the token alone", () => {
    expect(rightsCall(terms({ edition: single({ sold: 1 }), commercialPriceMutez: 5_000_000 }))).toEqual({
      contract: TEZOS_CONTRACTS.sale,
      entrypoint: "buy_commercial_rights",
      args: "4",
      amountMutez: 5_000_000,
    });
    expect(() => rightsCall(terms())).toThrow("Its commercial rights aren't on sale right now.");
  });
});
