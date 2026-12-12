import type { ReadyCollectionSettings } from "./collection-settings";
import { FREE_MUTEZ, mutezToTez, type MintChoices, type MintEdition, type MintFields } from "./mint-fields";

// What a registration writes on-chain (cap, end, floors) and what a listing asks, worked out once
// for the editor's checks and the server's build. The contract enforces the same rules again.

export const MAX_EDITION = 10_000;
/** The most a listing may set as copies per wallet (a wallet's limit can't usefully pass the largest edition). */
export const MAX_PER_WALLET = MAX_EDITION;
const MIN_OPEN_MS = 10 * 60_000;
const MAX_OPEN_MS = 10 * 366 * 24 * 3_600_000;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export type Registration = {
  cap: number | null;
  mintEnd: string | null;
  floorMutez: number;
  commercialFloorMutez: number | null;
};

export function editionFromInput(input: unknown, now: Date): Result<MintEdition> {
  const source = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (source.type === "1/1") return { ok: true, value: { type: "1/1" } };
  if (source.type === "limited") {
    const total = source.total;
    if (typeof total !== "number" || !Number.isInteger(total) || total < 2 || total > MAX_EDITION) {
      return { ok: false, error: `A limited edition has 2 to ${MAX_EDITION.toLocaleString("en")} copies.` };
    }
    return { ok: true, value: { type: "limited", total } };
  }
  if (source.type === "open") {
    const until = typeof source.until === "string" ? new Date(source.until) : null;
    if (!until || Number.isNaN(until.getTime())) return { ok: false, error: "Choose when the open edition ends." };
    const ahead = until.getTime() - now.getTime();
    if (ahead < MIN_OPEN_MS) return { ok: false, error: "The open edition must end at least 10 minutes from now." };
    if (ahead > MAX_OPEN_MS) return { ok: false, error: "The open edition must end within 10 years." };
    // Whole seconds: the chain keeps timestamps to the second.
    return { ok: true, value: { type: "open", until: new Date(Math.floor(until.getTime() / 1000) * 1000).toISOString() } };
  }
  return { ok: false, error: "Choose the edition type." };
}

/** The registration's values and the fields stored with the mint. */
export function registrationFor(edition: MintEdition, choices: MintChoices, settings: ReadyCollectionSettings) {
  const floorMutez = choices.free ? FREE_MUTEZ : settings.absoluteMinimumMutez;
  const commercialFloorMutez = choices.commercial && edition.type === "1/1" ? settings.commercialMinimumMutez : null;
  const registration: Registration = {
    cap: edition.type === "1/1" ? 1 : edition.type === "limited" ? edition.total : null,
    mintEnd: edition.type === "open" ? edition.until : null,
    floorMutez,
    commercialFloorMutez,
  };
  const fields: MintFields = {
    floorMutez,
    royaltyPercent: choices.royaltyPercent,
    commercialFloorMutez,
    showPeople: choices.showPeople,
    free: choices.free,
  };
  return { registration, fields };
}

/** A listing as the sale contract takes it; `maxPerWallet` counts every purchase a wallet makes of the artwork. */
export type Listing = { priceMutez: number; start: string; end: string | null; maxPerWallet: number };

/** A listing the contract will accept for this artwork, or why not (checked before the wallet opens). */
export function listingFor(
  input: { priceMutez: number | null; start: Date; end: Date | null; maxPerWallet: number },
  artwork: { floorMutez: number; singleCopy: boolean }
): Result<Listing> {
  if (input.priceMutez === null) return { ok: false, error: "Price: use a number in tez, up to six decimals." };
  if (input.priceMutez < artwork.floorMutez) {
    return { ok: false, error: `Price not allowed: below the absolute minimum of ${mutezToTez(artwork.floorMutez)} tez.` };
  }
  const limit = artwork.singleCopy ? 1 : input.maxPerWallet;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PER_WALLET) {
    return { ok: false, error: `Copies per wallet: 1 to ${MAX_PER_WALLET.toLocaleString("en")}.` };
  }
  if (Number.isNaN(input.start.getTime())) return { ok: false, error: "Choose when the sale starts." };
  if (input.end && !(input.end.getTime() > input.start.getTime())) {
    return { ok: false, error: "The sale must end after it starts." };
  }
  return {
    ok: true,
    value: {
      priceMutez: input.priceMutez,
      start: input.start.toISOString(),
      end: input.end ? input.end.toISOString() : null,
      maxPerWallet: limit,
    },
  };
}

/** A price under the collection's Minimum price needs the extra confirmation (never for Free). */
export const belowMinimumPrice = (priceMutez: number, settings: ReadyCollectionSettings, free: boolean) =>
  !free && priceMutez < settings.minimumPriceMutez;
