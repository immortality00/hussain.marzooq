import { mutezToTez } from "./mint-fields";
import type { ChainEdition } from "./token-state";

// Offers on an artwork minted here (NFT3i), as plain rules shared by the NFT window, the admin and the server. An
// offer lives on Hussain's own offers contract (lib/nft/tezos-contracts.ts): a collector's tez for one copy, held
// there until it is accepted (by Hussain for a copy the collection holds, or by a collector holding one), declined,
// withdrawn, or returned to its maker once expired. Amounts are whole mutez.

/** An offer still holding its tez on the contract: open, or expired and not yet returned. */
export type OpenOffer = { id: number; maker: string; amountMutez: number; expiry: string };

/** The lengths an offer can be made for, in days (the contract allows up to 31). */
export const OFFER_DAYS = [1, 3, 7, 30] as const;
export type OfferDays = (typeof OFFER_DAYS)[number];
export const DEFAULT_OFFER_DAYS: OfferDays = 7;

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : null);
const natural = (value: unknown) => (typeof value === "string" && /^\d{1,18}$/.test(value) ? Number(value) : null);

/** One entry of the contract's `offers` big map as TzKT gives it (key: the offer's id), or null when it isn't one. */
export function parseOffer(key: unknown, value: unknown): OpenOffer | null {
  const id = natural(key);
  const source = record(value);
  const amountMutez = natural(source?.amount);
  const maker = typeof source?.maker === "string" ? source.maker : null;
  const expiry = typeof source?.expiry === "string" && Number.isFinite(Date.parse(source.expiry)) ? source.expiry : null;
  if (id === null || amountMutez === null || amountMutez <= 0 || !maker || !expiry) return null;
  return { id, maker, amountMutez, expiry };
}

/** Offers kept with an artwork's chain facts, read back whole or not at all (undefined: none were kept). */
export function storedOffers(value: unknown): OpenOffer[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const offers = value.map((entry) => {
    const { id, maker, amountMutez, expiry } = record(entry) ?? {};
    const whole = (count: unknown): count is number => typeof count === "number" && Number.isSafeInteger(count) && count >= 0;
    return whole(id) && whole(amountMutez) && typeof maker === "string" && typeof expiry === "string" && Number.isFinite(Date.parse(expiry))
      ? { id, maker, amountMutez, expiry }
      : null;
  });
  return offers.every((offer): offer is OpenOffer => offer !== null) ? offers : undefined;
}

/** The token an entry of the `offers` big map is for, or null. */
export const offerTokenOf = (value: unknown) => natural(record(value)?.token_id);

/** Highest first, the earlier of two equal ones first: how offers are listed and answered. */
export const highestFirst = <T extends { amountMutez: number; id: number }>(offers: T[]): T[] => [...offers].sort((a, b) => b.amountMutez - a.amountMutez || a.id - b.id);

/** Newest first: the contract numbers offers in the order they are made. */
export const newestFirst = (offers: OpenOffer[]) => [...offers].sort((a, b) => b.id - a.id);

/** `expiry` null: an offer made on objkt with no end. */
export const isExpired = (offer: { expiry: string | null }, now: Date) => offer.expiry !== null && Date.parse(offer.expiry) <= now.getTime();

/** When an offer made now for `days` ends, as the contract's timestamp (whole seconds). */
export function offerExpiry(days: number, now: Date): string {
  const seconds = Math.floor(now.getTime() / 1000) + days * 86_400;
  return new Date(seconds * 1000).toISOString().replace(".000Z", "Z");
}

/** Royalties as the offers contract records them: basis points, 10,000 a whole (10% is 1,000). */
export const royaltyBps = (percent: number) => Math.round(percent * 100);

/**
 * What a holder accepting an offer receives, and the royalty that goes to the payout contract: the contract cuts the
 * royalty down to the whole mutez (Michelson's EDIV), and the holder gets the rest.
 */
export function holderShare(amountMutez: number, royalty: number): { royaltyMutez: number; restMutez: number } {
  const royaltyMutez = Math.floor((amountMutez * royalty) / 10_000);
  return { royaltyMutez, restMutez: amountMutez - royaltyMutez };
}

/** Why an amount can't be offered, in a collector's words; null when it can. The contract refuses less than the floor. */
export function offerAmountRefusal(amountMutez: number | null, floorMutez: number): string | null {
  if (amountMutez === null || amountMutez <= 0) return "Enter an amount.";
  if (amountMutez < floorMutez) return `The lowest offer for this artwork is ${mutezToTez(floorMutez)} XTZ.`;
  return null;
}

/**
 * Whether Hussain can accept an offer for a copy the collection still holds (or an open edition still creating them):
 * not closed or retired, a held copy left or an open edition before its end.
 */
export function canAcceptHeld(edition: ChainEdition | null, now: Date): boolean {
  if (!edition || edition.retired || edition.closed) return false;
  if (edition.cap === null) return !edition.mintEnd || Date.parse(edition.mintEnd) > now.getTime();
  return edition.sold < edition.cap;
}

/**
 * Whether an offer can't be made: never registered, retired, or no copy left that anyone could hand over — none held by
 * the collection and every one sold since burned. (The contract would take the tez; the site doesn't offer to.)
 */
export function offersClosed(edition: ChainEdition | null, burned: number, now: Date): boolean {
  if (!edition || edition.retired) return true;
  return !canAcceptHeld(edition, now) && edition.sold - burned <= 0;
}

/** "an offer" / "2 offers", for sentences. */
export const offersCount = (count: number) => (count === 1 ? "an offer" : `${count} offers`);

/**
 * Why Close, Retire, Burn or Delete must wait (Hussain, NFT3i): offers on the artwork still hold their makers' tez, and
 * stay in the way until each is accepted, declined, withdrawn or returned. Null when none does.
 */
export function offersHoldingText(count: number, on = "it"): string | null {
  if (count <= 0) return null;
  return count === 1
    ? `An offer on ${on} still holds its maker's tez: accept or decline it first, or wait until it is withdrawn or returned.`
    : `${count} offers on ${on} still hold their makers' tez: accept or decline them first, or wait until they are withdrawn or returned.`;
}
