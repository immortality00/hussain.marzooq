import { describe, expect, test } from "vitest";
import {
  collectionReady,
  collectionSettingsForm,
  collectionSettingsForSave,
  EMPTY_COLLECTION_SETTINGS,
} from "@/lib/nft/collection-settings";

const good = { royalty: "10", minimumPrice: "5", absoluteMinimum: "2", commercialMinimum: "20" };

describe("collection settings", () => {
  test("store tez as mutez", () => {
    expect(collectionSettingsForSave(good)).toEqual({
      ok: true,
      value: { royaltyPercent: 10, minimumPriceMutez: 5_000_000, absoluteMinimumMutez: 2_000_000, commercialMinimumMutez: 20_000_000 },
    });
    expect(collectionSettingsForSave({ ...good, minimumPrice: "2" }).ok).toBe(true);
  });

  test.each([
    [{ ...good, royalty: "26" }, "Default royalty: use a number from 0 to 25, up to two decimals."],
    [{ ...good, absoluteMinimum: "0" }, "Absolute minimum must be more than 0."],
    [{ ...good, absoluteMinimum: "" }, "Absolute minimum: use a number in tez, up to six decimals."],
    [{ ...good, minimumPrice: "1.999999" }, "Minimum price can't be below the absolute minimum."],
    [{ ...good, commercialMinimum: "-1" }, "Commercial rights minimum: use a number in tez, up to six decimals."],
    [{ ...good, commercialMinimum: { $gt: 0 } }, "Commercial rights minimum: use a number in tez, up to six decimals."],
    [null, "Default royalty: use a number from 0 to 25, up to two decimals."],
  ])("refuse %j", (input, error) => {
    expect(collectionSettingsForSave(input)).toEqual({ ok: false, error });
  });

  test("nothing can be minted until the prices are set", () => {
    expect(collectionReady(EMPTY_COLLECTION_SETTINGS)).toBe(false);
    expect(EMPTY_COLLECTION_SETTINGS.royaltyPercent).toBe(10);
    const ready = { ...EMPTY_COLLECTION_SETTINGS, minimumPriceMutez: 5, absoluteMinimumMutez: 2, commercialMinimumMutez: 20 };
    expect(collectionReady(ready)).toBe(true);
    expect(collectionSettingsForm(ready)).toEqual({ royalty: "10", minimumPrice: "0.000005", absoluteMinimum: "0.000002", commercialMinimum: "0.00002" });
    expect(collectionSettingsForm(EMPTY_COLLECTION_SETTINGS).minimumPrice).toBe("");
  });
});
