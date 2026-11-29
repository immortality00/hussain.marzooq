import { describe, expect, test } from "vitest";
import { priceNote } from "@/lib/nft/price-limits";

// Said beside a price field as it is typed: refused below the lowest the contract accepts, a warning below
// the Minimum price (the site asks twice, then Face ID or the password).
const mint = { lowestMutez: 2_000_000, lowestName: "absolute minimum", minimumMutez: 5_000_000 };

describe("priceNote", () => {
  test("nothing for an empty field or a price within the limits", () => {
    expect(priceNote("", mint)).toBeNull();
    expect(priceNote("  ", mint)).toBeNull();
    expect(priceNote("5", mint)).toBeNull();
    expect(priceNote("12.5", mint)).toBeNull();
  });

  test("below the absolute minimum is not allowed", () => {
    expect(priceNote("1.999999", mint)).toEqual({ tone: "error", text: "Not allowed: below the absolute minimum of 2 tez." });
    expect(priceNote("0", mint)?.tone).toBe("error");
  });

  test("below the minimum price is a warning", () => {
    expect(priceNote("2", mint)).toEqual({ tone: "warning", text: "Below the minimum price of 5 tez." });
    expect(priceNote("4.999999", mint)?.tone).toBe("warning");
  });

  test("a price that isn't a tez amount", () => {
    expect(priceNote("abc", mint)).toEqual({ tone: "error", text: "Use a number in tez, up to six decimals." });
    expect(priceNote("1.0000001", mint)?.tone).toBe("error");
    expect(priceNote("-3", mint)?.tone).toBe("error");
  });

  test("a commercial price has only its minimum; a free artwork's listing has no minimum price", () => {
    const commercial = { lowestMutez: 1_000_000_000, lowestName: "commercial rights minimum" };
    expect(priceNote("999", commercial)).toEqual({ tone: "error", text: "Not allowed: below the commercial rights minimum of 1000 tez." });
    expect(priceNote("1000", commercial)).toBeNull();
    expect(priceNote("0.000001", { lowestMutez: 1, lowestName: "absolute minimum", minimumMutez: null })).toBeNull();
  });
});
