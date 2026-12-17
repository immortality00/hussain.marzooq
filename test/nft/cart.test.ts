import { describe, expect, test } from "vitest";
import {
  addToCart,
  buyable,
  CART_LIMIT,
  cartTotalMutez,
  changeLine,
  checkLine,
  cartRoom,
  estimateText,
  inCartText,
  networkCostMutez,
  resaleCostMutez,
  parseCart,
  removeFromCart,
  type CartLine,
} from "@/lib/nft/cart";
import { refusedCallIndex } from "@/lib/nft/contract-errors";
import type { PurchaseTerms } from "@/lib/nft/purchase";

// The cart's rules: lines that name an artwork and a choice only (never a price), one per artwork, ten at most;
// each checked against what the chain offers now; the network costs a wallet will pay on top.

const id = (n: number) => `64b0000000000000000000${String(n).padStart(2, "0")}`;
const line = (n: number, over: Partial<CartLine> = {}): CartLine => ({ id: id(n), quantity: 1, commercial: false, ...over });

const terms = (over: Partial<PurchaseTerms> = {}): PurchaseTerms => ({
  tokenId: 4,
  status: "available",
  priceMutez: 2_000_000,
  maxQuantity: 3,
  perWallet: 3,
  bought: null,
  left: 10,
  commercialPriceMutez: null,
  rightsPriceMutez: null,
  start: null,
  end: null,
  ...over,
});

describe("a stored cart", () => {
  test("keeps only lines in their shape, each artwork once, ten at most, never a price", () => {
    expect(parseCart("x")).toEqual([]);
    expect(parseCart(null)).toEqual([]);
    expect(
      parseCart([
        { id: id(1).toUpperCase(), quantity: 2, commercial: true, priceMutez: 1 },
        { id: id(1), quantity: 5 },
        { id: "not-an-id", quantity: 1 },
        { id: id(2), quantity: 0 },
        { id: id(3), quantity: 1.5 },
        { id: id(4), quantity: 20_000 },
        { id: id(5), quantity: 1, commercial: "yes" },
        "junk",
      ])
    ).toEqual([
      { id: id(1), quantity: 2, commercial: true },
      { id: id(5), quantity: 1, commercial: false },
    ]);
    expect(parseCart(Array.from({ length: 14 }, (_, n) => line(n)))).toHaveLength(CART_LIMIT);
  });
});

describe("adding, changing, removing", () => {
  test("an artwork is added once: adding it again makes its line the new choice", () => {
    const first = addToCart([], line(1));
    expect(first).toEqual({ lines: [line(1)], added: true });
    expect(addToCart(first.lines, line(1, { quantity: 3 }))).toEqual({ lines: [line(1, { quantity: 3 })], added: true });
  });

  test("a full cart takes nothing new, but still updates an artwork already in it", () => {
    const full = Array.from({ length: CART_LIMIT }, (_, n) => line(n));
    expect(addToCart(full, line(50))).toEqual({ lines: full, added: false });
    expect(addToCart(full, line(0, { quantity: 2 })).added).toBe(true);
  });

  test("a change that isn't valid leaves the line as it was", () => {
    const lines = [line(1), line(2)];
    expect(changeLine(lines, id(2), { quantity: 2 })).toEqual([line(1), line(2, { quantity: 2 })]);
    expect(changeLine(lines, id(2), { quantity: 0 })).toEqual(lines);
    expect(removeFromCart(lines, [id(1)])).toEqual([line(2)]);
  });
});

describe("a line against the chain's terms", () => {
  test("gone from the site: left out, said so", () => {
    expect(checkLine(line(1), null)).toMatchObject({ purchase: null, refusal: "This artwork is no longer available." });
  });

  test("copies are kept within what the listing allows now; rights always come with one copy", () => {
    expect(checkLine(line(1, { quantity: 5 }), terms()).purchase).toEqual({ tokenId: 4, quantity: 3, commercial: false });
    expect(checkLine(line(1, { quantity: 2 }), terms()).totalMutez).toBe(4_000_000);
    const rights = checkLine(line(1, { quantity: 2, commercial: true }), terms({ maxQuantity: 1, commercialPriceMutez: 500_000_000 }));
    expect(rights).toMatchObject({ purchase: { quantity: 1, commercial: true }, totalMutez: 502_000_000, refusal: null });
  });

  test("anything the chain wouldn't sell is left out with its reason", () => {
    expect(checkLine(line(1), terms({ status: "sold-out", maxQuantity: 0, priceMutez: null })).refusal).toBe("Sold out.");
    expect(checkLine(line(1), terms({ status: "paused", maxQuantity: 0, priceMutez: null })).refusal).toBe("This sale is paused.");
    expect(checkLine(line(1, { commercial: true }), terms()).refusal).toBe("Its commercial rights aren't on sale right now.");
  });

  test("the total covers only the lines that can be bought", () => {
    const checks = [
      checkLine(line(1, { quantity: 2 }), terms()),
      checkLine(line(2), terms({ tokenId: 5, priceMutez: 1_000_000 })),
      checkLine(line(3), terms({ tokenId: 6, status: "sold-out", maxQuantity: 0, priceMutez: null })),
    ];
    expect(buyable(checks).map((check) => check.line.id)).toEqual([id(1), id(2)]);
    expect(cartTotalMutez(checks)).toBe(5_000_000);
  });
});

describe("network costs", () => {
  test("a fee for each purchase, and storage only for artworks the wallet doesn't hold yet", () => {
    // A first purchase stores the copy in the wallet and the wallet's count on the sale contract.
    expect(networkCostMutez([4, 5], null)).toBe(2 * (2_000 + 16_750 + 16_750));
    expect(networkCostMutez([4, 5], { "4": 2 })).toBe(2_000 + 16_750 + 2_000 + 16_750 + 16_750);
    expect(networkCostMutez([4, 5], { "4": 2 }, { "4": 2 })).toBe(2_000 + 2_000 + 16_750 + 16_750);
    // Holding copies it didn't buy (sent to it): the count is still new.
    expect(networkCostMutez([4], { "4": 1 }, {})).toBe(2_000 + 16_750);
    // A collector's listing: objkt's fee, and the copy's storage only in a wallet without one.
    expect(resaleCostMutez(false)).toBe(2_500 + 16_750);
    expect(resaleCostMutez(true)).toBe(2_500);
    expect(estimateText(resaleCostMutez(false))).toBe("0.020");
    expect(estimateText(40_500)).toBe("0.041");
    expect(estimateText(3_500)).toBe("0.004");
  });
});

describe("which artwork the contracts would refuse", () => {
  const content = (status: string, internal?: string) => ({
    kind: "transaction",
    metadata: {
      operation_result: { status },
      ...(internal ? { internal_operation_results: [{ result: { status: internal } }] } : {}),
    },
  });
  const operationError = (contents: unknown[]) => ({ name: "TezosOperationError", errors: [], operationsWithResults: contents });

  test("the call whose own result failed, counted among the transactions (a first operation's reveal isn't one)", () => {
    expect(refusedCallIndex(operationError([content("backtracked"), content("failed"), content("skipped")]))).toBe(1);
    expect(refusedCallIndex(operationError([{ kind: "reveal", metadata: { operation_result: { status: "applied" } } }, content("failed")]))).toBe(0);
  });

  test("or whose internal call failed: the collection refusing the sale's mint", () => {
    expect(refusedCallIndex(operationError([content("backtracked", "backtracked"), content("backtracked", "failed")]))).toBe(1);
  });

  test("nothing to tell: null", () => {
    expect(refusedCallIndex(operationError([content("backtracked")]))).toBeNull();
    expect(refusedCallIndex(new Error("No connection."))).toBeNull();
    expect(refusedCallIndex({ name: "TezosOperationError" })).toBeNull();
  });
});

describe("an artwork already in the cart", () => {
  test("more copies can be added up to what one purchase may take; a 1/1 or a line with its rights is full", () => {
    expect(cartRoom(undefined, 3)).toBe(3);
    expect(cartRoom(line(1, { quantity: 2 }), 3)).toBe(1);
    expect(cartRoom(line(1, { quantity: 3 }), 3)).toBe(0);
    expect(cartRoom(line(1), 1)).toBe(0);
    expect(cartRoom(line(1, { commercial: true }), 1)).toBe(0);
    // A listing whose limit dropped below what's in the cart: no room, never a negative.
    expect(cartRoom(line(1, { quantity: 3 }), 2)).toBe(0);
  });

  test("the note under Add to cart says what the cart holds", () => {
    expect(inCartText(line(1), false)).toBe("In cart: 1 copy.");
    expect(inCartText(line(1, { quantity: 3 }), false)).toBe("In cart: 3 copies.");
    expect(inCartText(line(1), true)).toBe("In cart.");
    expect(inCartText(line(1, { commercial: true }), true)).toBe("In cart, with its commercial rights.");
  });
});
