import { mutezToTez, ROYALTY_DEFAULT_PERCENT, ROYALTY_MAX_PERCENT, royaltyPercentOf, tezToMutez } from "./mint-fields";

// One collection's prices, set on the Collections page. None has a default: an artwork's floor is
// permanent once registered, so nothing can be minted until the admin has set them.

export type CollectionSettings = {
  royaltyPercent: number;
  /** Listing below it asks twice, then Face ID or the password. The site's own guard. */
  minimumPriceMutez: number | null;
  /** Written into every registration as the contract's floor: nothing can ever sell below it. */
  absoluteMinimumMutez: number | null;
  /** Written as the commercial rights floor when an artwork offers them. */
  commercialMinimumMutez: number | null;
  updatedAt: string | null;
};

export type ReadyCollectionSettings = CollectionSettings & {
  minimumPriceMutez: number;
  absoluteMinimumMutez: number;
  commercialMinimumMutez: number;
};

export const EMPTY_COLLECTION_SETTINGS: CollectionSettings = {
  royaltyPercent: ROYALTY_DEFAULT_PERCENT,
  minimumPriceMutez: null,
  absoluteMinimumMutez: null,
  commercialMinimumMutez: null,
  updatedAt: null,
};

export const collectionReady = (settings: CollectionSettings): settings is ReadyCollectionSettings =>
  settings.minimumPriceMutez !== null &&
  settings.absoluteMinimumMutez !== null &&
  settings.commercialMinimumMutez !== null;

export type StoredCollectionSettings = Omit<ReadyCollectionSettings, "updatedAt">;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

function price(source: Record<string, unknown>, key: string, label: string): Result<number> {
  const mutez = tezToMutez(source[key]);
  if (mutez === null) return { ok: false, error: `${label}: use a number in tez, up to six decimals.` };
  if (mutez <= 0) return { ok: false, error: `${label} must be more than 0.` };
  return { ok: true, value: mutez };
}

/** The settings as stored, from the form's tez strings, or the reason they are refused. */
export function collectionSettingsForSave(input: unknown): Result<StoredCollectionSettings> {
  const source = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};

  const royaltyPercent = royaltyPercentOf(source.royalty);
  if (royaltyPercent === null) {
    return { ok: false, error: `Default royalty: use a number from 0 to ${ROYALTY_MAX_PERCENT}, up to two decimals.` };
  }
  const absolute = price(source, "absoluteMinimum", "Absolute minimum");
  if (!absolute.ok) return absolute;
  const minimum = price(source, "minimumPrice", "Minimum price");
  if (!minimum.ok) return minimum;
  if (minimum.value < absolute.value) {
    return { ok: false, error: "Minimum price can't be below the absolute minimum." };
  }
  const commercial = price(source, "commercialMinimum", "Commercial rights minimum");
  if (!commercial.ok) return commercial;

  return {
    ok: true,
    value: {
      royaltyPercent,
      minimumPriceMutez: minimum.value,
      absoluteMinimumMutez: absolute.value,
      commercialMinimumMutez: commercial.value,
    },
  };
}

/** What a save set, in words: "Minimum price 12 tez · absolute minimum 1 tez · commercial rights minimum 20 tez · royalty
 * 10%". */
export function settingsSummary(value: StoredCollectionSettings): string {
  return [
    `Minimum price ${mutezToTez(value.minimumPriceMutez)} tez`,
    `absolute minimum ${mutezToTez(value.absoluteMinimumMutez)} tez`,
    `commercial rights minimum ${mutezToTez(value.commercialMinimumMutez)} tez`,
    `royalty ${value.royaltyPercent}%`,
  ].join(" · ");
}

/** Whether a save sets what is already stored: nothing changed, so nothing to keep as news. */
export function sameSettings(stored: CollectionSettings, value: StoredCollectionSettings): boolean {
  return (
    stored.royaltyPercent === value.royaltyPercent &&
    stored.minimumPriceMutez === value.minimumPriceMutez &&
    stored.absoluteMinimumMutez === value.absoluteMinimumMutez &&
    stored.commercialMinimumMutez === value.commercialMinimumMutez
  );
}

/** The form's starting values (tez strings). */
export function collectionSettingsForm(settings: CollectionSettings) {
  const tez = (mutez: number | null) => (mutez === null ? "" : mutezToTez(mutez));
  return {
    royalty: String(settings.royaltyPercent),
    minimumPrice: tez(settings.minimumPriceMutez),
    absoluteMinimum: tez(settings.absoluteMinimumMutez),
    commercialMinimum: tez(settings.commercialMinimumMutez),
  };
}
