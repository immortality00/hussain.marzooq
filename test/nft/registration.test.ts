import { describe, expect, test } from "vitest";
import { belowMinimumPrice, editionFromInput, listingFor, registrationFor } from "@/lib/nft/registration";
import type { ReadyCollectionSettings } from "@/lib/nft/collection-settings";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const settings: ReadyCollectionSettings = {
  royaltyPercent: 10,
  minimumPriceMutez: 5_000_000,
  absoluteMinimumMutez: 2_000_000,
  commercialMinimumMutez: 20_000_000,
  updatedAt: null,
};
const choices = { royaltyPercent: 12.5, showPeople: false, free: false, commercial: false };

describe("edition", () => {
  test("1/1, limited and open", () => {
    expect(editionFromInput({ type: "1/1" }, NOW)).toEqual({ ok: true, value: { type: "1/1" } });
    expect(editionFromInput({ type: "limited", total: 25 }, NOW)).toEqual({ ok: true, value: { type: "limited", total: 25 } });
    // The chain keeps whole seconds: the end is rounded down to one.
    expect(editionFromInput({ type: "open", until: "2026-12-01T10:00:30.900Z" }, NOW)).toEqual({
      ok: true,
      value: { type: "open", until: "2026-12-01T10:00:30.000Z" },
    });
  });

  test.each([
    [{ type: "limited", total: 1 }, "A limited edition has 2 to 10,000 copies."],
    [{ type: "limited", total: 10_001 }, "A limited edition has 2 to 10,000 copies."],
    [{ type: "limited", total: 2.5 }, "A limited edition has 2 to 10,000 copies."],
    [{ type: "open", until: "nope" }, "Choose when the open edition ends."],
    [{ type: "open", until: "2026-11-28T12:05:00.000Z" }, "The open edition must end at least 10 minutes from now."],
    [{ type: "open", until: "2040-01-01T00:00:00.000Z" }, "The open edition must end within 10 years."],
    [{ type: "auction" }, "Choose the edition type."],
    [null, "Choose the edition type."],
  ])("refuses %j", (input, error) => {
    expect(editionFromInput(input, NOW)).toEqual({ ok: false, error });
  });
});

describe("registration", () => {
  test("the floor is the absolute minimum, or 1 mutez when free", () => {
    expect(registrationFor({ type: "limited", total: 10 }, choices, settings).registration).toEqual({
      cap: 10,
      mintEnd: null,
      floorMutez: 2_000_000,
      commercialFloorMutez: null,
    });
    const free = registrationFor({ type: "1/1" }, { ...choices, free: true }, settings);
    expect(free.registration.floorMutez).toBe(1);
    expect(free.fields).toEqual({ floorMutez: 1, royaltyPercent: 12.5, commercialFloorMutez: null, showPeople: false, free: true });
  });

  test("commercial rights take the collection's minimum, on a 1/1 only; an open edition has no cap", () => {
    expect(registrationFor({ type: "1/1" }, { ...choices, commercial: true }, settings).registration.commercialFloorMutez).toBe(20_000_000);
    expect(registrationFor({ type: "limited", total: 3 }, { ...choices, commercial: true }, settings).registration.commercialFloorMutez).toBeNull();
    expect(registrationFor({ type: "open", until: "2026-12-01T10:00:00.000Z" }, choices, settings).registration).toMatchObject({
      cap: null,
      mintEnd: "2026-12-01T10:00:00.000Z",
    });
  });
});

describe("listing", () => {
  const start = new Date("2026-11-28T11:59:00.000Z");

  test("checks the price against the artwork's floor, and a 1/1 sells one per wallet", () => {
    expect(listingFor({ priceMutez: 2_000_000, start, end: null, maxPerWallet: 9 }, { floorMutez: 2_000_000, singleCopy: true })).toEqual({
      ok: true,
      value: { priceMutez: 2_000_000, start: start.toISOString(), end: null, maxPerWallet: 1 },
    });
    expect(listingFor({ priceMutez: 1_999_999, start, end: null, maxPerWallet: 1 }, { floorMutez: 2_000_000, singleCopy: true })).toEqual({
      ok: false,
      error: "Price not allowed: below the absolute minimum of 2 tez.",
    });
  });

  test.each([
    [{ priceMutez: null, start, end: null, maxPerWallet: 1 }, "Price: use a number in tez, up to six decimals."],
    [{ priceMutez: 9, start, end: null, maxPerWallet: 0 }, "Copies per wallet: 1 to 10,000."],
    [{ priceMutez: 9, start, end: null, maxPerWallet: 10_001 }, "Copies per wallet: 1 to 10,000."],
    [{ priceMutez: 9, start, end: null, maxPerWallet: 1.5 }, "Copies per wallet: 1 to 10,000."],
    [{ priceMutez: 9, start: new Date("x"), end: null, maxPerWallet: 1 }, "Choose when the sale starts."],
    [{ priceMutez: 9, start, end: start, maxPerWallet: 1 }, "The sale must end after it starts."],
  ])("refuses %j", (input, error) => {
    expect(listingFor(input, { floorMutez: 1, singleCopy: false })).toEqual({ ok: false, error });
  });

  test("only a price under the minimum price, never free, asks for the extra confirmation", () => {
    expect(belowMinimumPrice(4_999_999, settings, false)).toBe(true);
    expect(belowMinimumPrice(5_000_000, settings, false)).toBe(false);
    expect(belowMinimumPrice(1, settings, true)).toBe(false);
  });
});
