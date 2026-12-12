import { describe, expect, test } from "vitest";
import { planMint, type MintForm } from "@/app/admin/(protected)/media/lib/mint/mint-plan";
import { EMPTY_COLLECTION_SETTINGS } from "@/lib/nft/collection-settings";

const NOW = new Date("2026-11-28T12:00:00.000Z");
const settings = { ...EMPTY_COLLECTION_SETTINGS, minimumPriceMutez: 5_000_000, absoluteMinimumMutez: 2_000_000, commercialMinimumMutez: 20_000_000 };
const file = new File(["x"], "dune.jpg", { type: "image/jpeg" });
const form: MintForm = {
  file,
  editionType: "1/1",
  total: "1",
  until: "",
  free: false,
  price: "",
  maxPerWallet: "1",
  commercial: false,
  commercialPrice: "",
};

describe("planMint", () => {
  test("no price: registered now, listed later", () => {
    expect(planMint(form, settings, NOW)).toEqual({
      ok: true,
      plan: { file, edition: { type: "1/1" }, listing: null, commercialPriceMutez: null, belowMinimum: false },
    });
  });

  test("a price lists it from a minute ago, so the chain's clock has passed the start", () => {
    const planned = planMint({ ...form, price: "6" }, settings, NOW);
    expect(planned.ok && planned.plan.listing).toEqual({ priceMutez: 6_000_000, start: "2026-11-28T11:59:00.000Z", end: null, maxPerWallet: 1 });
    expect(planned.ok && planned.plan.belowMinimum).toBe(false);
  });

  test("between the absolute minimum and the minimum price it needs the extra confirmation; below the floor it is refused", () => {
    const low = planMint({ ...form, price: "3" }, settings, NOW);
    expect(low.ok && low.plan.belowMinimum).toBe(true);
    expect(planMint({ ...form, price: "1.5" }, settings, NOW)).toEqual({ ok: false, error: "Price not allowed: below the absolute minimum of 2 tez." });
  });

  test("free lists it at 1 mutez with no extra confirmation", () => {
    const free = planMint({ ...form, free: true, price: "99" }, settings, NOW);
    expect(free.ok && free.plan.listing?.priceMutez).toBe(1);
    expect(free.ok && free.plan.belowMinimum).toBe(false);
  });

  test("an edition keeps its copies per purchase; commercial rights are for a 1/1, at least the minimum", () => {
    const edition = planMint({ ...form, editionType: "limited", total: "10", price: "6", maxPerWallet: "3" }, settings, NOW);
    expect(edition.ok && edition.plan.listing?.maxPerWallet).toBe(3);
    expect(planMint({ ...form, editionType: "limited", total: "10", commercial: true }, settings, NOW)).toEqual({
      ok: false,
      error: "Commercial rights are for single-copy artworks only.",
    });
    expect(planMint({ ...form, commercial: true, commercialPrice: "19" }, settings, NOW)).toEqual({
      ok: false,
      error: "Commercial price not allowed: below the commercial rights minimum of 20 tez.",
    });
    const commercial = planMint({ ...form, commercial: true, commercialPrice: "25" }, settings, NOW);
    expect(commercial.ok && commercial.plan.commercialPriceMutez).toBe(25_000_000);
  });

  test.each([
    [{ file: null }, "Choose the artwork's original file."],
    [{ editionType: "limited", total: "1" }, "A limited edition has 2 to 10,000 copies."],
    [{ editionType: "open", until: "" }, "Choose when the open edition ends."],
    [{ price: "abc" }, "Price: use a number in tez, up to six decimals."],
  ])("refuses %j", (over, error) => {
    expect(planMint({ ...form, ...over } as MintForm, settings, NOW)).toEqual({ ok: false, error });
  });

  test("nothing until the collection's prices are set", () => {
    expect(planMint(form, EMPTY_COLLECTION_SETTINGS, NOW)).toEqual({ ok: false, error: "Set the collection's prices on the Collections page first." });
  });
});
