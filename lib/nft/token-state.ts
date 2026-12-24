import { MUTEZ_PER_TEZ } from "./mint-fields";
import { storedOffers, type OpenOffer } from "./offers";

// A registered artwork as the contracts hold it, and what the site shows from that.
// Parsed from TzKT's JSON (numbers arrive as strings); shared by the admin and the public page.
// Since v4 (NFT2d) an artwork's copies exist from its registration, held by the collection until bought: a 1/1's
// copy, every copy of a limited edition, one copy of an open edition (which creates more once that one is sold).

export type ChainEdition = {
  cap: number | null;
  /** Copies ever created: at registration (held by the collection), and by an open edition's purchases. */
  minted: number;
  /** Copies bought, handed over or created for the buyer: what "collected" counts. */
  sold: number;
  /** Ended at what had sold: the copies still held were destroyed and nothing more can be bought. */
  closed: boolean;
  mintEnd: string | null;
  floorMutez: number;
  retired: boolean;
  historyCount: number;
  commercialFloorMutez: number | null;
  commercial: boolean;
};

/** A listing on the sale contract. `maxPerWallet`: the most copies one wallet may buy of the artwork, over all its
 * purchases (the sale contract counts each buyer's copies). */
export type ChainSale = { priceMutez: number; start: string; end: string | null; maxPerWallet: number; paused: boolean };

export type TokenChainState = {
  tokenId: number;
  edition: ChainEdition | null;
  sale: ChainSale | null;
  commercialPriceMutez: number | null;
  salesPaused: boolean;
  readAt: string;
  /** Collectors holding a copy, when it was read with the rest: TzKT's count less the collection itself. */
  holders?: number | null;
  /** Copies their collectors burned: TzKT's count less the held copies a close or a retirement destroyed. */
  burned?: number | null;
  /** The offers still holding tez on it, newest first, and its royalty for offers a holder accepts (basis points; null:
   * none recorded). Absent on facts stored before the site kept them. */
  offers?: OpenOffer[];
  offersRoyalty?: number | null;
};

export type TokenStatus = "retired" | "sold-out" | "ended" | "not-listed" | "paused" | "scheduled" | "available";

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : null);

function count(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value : "";
  return /^\d{1,18}$/.test(text) ? Number(text) : null;
}

const time = (value: unknown) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null);

export function parseChainEdition(value: unknown): ChainEdition | null {
  const source = record(value);
  if (!source) return null;
  const minted = count(source.minted);
  const sold = count(source.sold);
  const floorMutez = count(source.floor);
  if (minted === null || sold === null || floorMutez === null || typeof source.retired !== "boolean" || typeof source.closed !== "boolean") {
    return null;
  }
  return {
    cap: source.cap === null ? null : count(source.cap),
    minted,
    sold,
    closed: source.closed,
    mintEnd: time(source.mint_end),
    floorMutez,
    retired: source.retired,
    historyCount: count(source.history_count) ?? 0,
    commercialFloorMutez: source.commercial_floor === null ? null : count(source.commercial_floor),
    commercial: source.commercial === true,
  };
}

export function parseChainSale(value: unknown): ChainSale | null {
  const source = record(value);
  if (!source) return null;
  const priceMutez = count(source.price);
  const maxPerWallet = count(source.max_per_wallet);
  const start = time(source.start);
  if (priceMutez === null || maxPerWallet === null || !start) return null;
  return { priceMutez, start, end: time(source.end), maxPerWallet, paused: source.paused === true };
}

export const parseMutez = count;

/** Copies left to buy in a limited edition (none once it's closed); null for an open edition. */
export function remainingCopies(edition: ChainEdition): number | null {
  if (edition.cap === null) return null;
  return edition.closed || edition.retired ? 0 : Math.max(0, edition.cap - edition.sold);
}

/**
 * Copies the collection still holds: only a purchase hands them over, and only a close or a retirement destroys
 * them, so they follow from the edition alone.
 */
export function heldCopies(edition: ChainEdition): number {
  if (edition.closed || edition.retired) return 0;
  return Math.max(0, (edition.cap ?? 1) - edition.sold);
}

/** Held copies a close or a retirement destroyed (they count in TzKT's burned copies). */
export function destroyedHeldCopies(edition: ChainEdition): number {
  return edition.closed || edition.retired ? Math.max(0, (edition.cap ?? 1) - edition.sold) : 0;
}

/** TzKT's counts as the site shows them: collectors (never the collection) and the copies collectors burned. */
export function collectorCounts(edition: ChainEdition | null, counts: { holders: number; burned: number }) {
  return {
    holders: Math.max(0, counts.holders - (edition && heldCopies(edition) > 0 ? 1 : 0)),
    burned: Math.max(0, counts.burned - (edition ? destroyedHeldCopies(edition) : 0)),
  };
}

export function tokenStatus(state: TokenChainState, now: Date): TokenStatus {
  const { edition, sale } = state;
  if (!edition || edition.retired) return "retired";
  if (edition.cap !== null && edition.sold >= edition.cap) return "sold-out";
  if (edition.closed) return "ended";
  const at = now.getTime();
  if (edition.mintEnd && Date.parse(edition.mintEnd) <= at) return "ended";
  if (!sale) return "not-listed";
  if (sale.end && Date.parse(sale.end) <= at) return "ended";
  if (sale.paused || state.salesPaused) return "paused";
  if (Date.parse(sale.start) > at) return "scheduled";
  return "available";
}

export const TOKEN_STATUS_LABEL: Record<TokenStatus, string> = {
  retired: "Retired",
  "sold-out": "Sold out",
  ended: "Ended",
  "not-listed": "Coming soon",
  paused: "Paused",
  scheduled: "Scheduled",
  available: "Available",
};

/** Whether the artwork can be collected at its listed price right now, or soon (a listing not started yet). */
export const priceShown = (status: TokenStatus) => status === "available" || status === "scheduled";

/**
 * The stored `nft` fields a site-minted artwork shows with, worked out from its chain state. A paused,
 * removed or ended listing shows no price: nobody can collect it at one.
 */
export function nftFieldsFromChain(state: TokenChainState, now: Date) {
  const status = tokenStatus(state, now);
  const edition = state.edition;
  return {
    state: status,
    status: status === "available" ? "available" : status === "sold-out" || status === "ended" ? "sold" : "coming-soon",
    price: state.sale && priceShown(status) ? state.sale.priceMutez / MUTEZ_PER_TEZ : null,
    editionsTotal: edition?.cap ?? null,
    editionsRemaining: edition ? remainingCopies(edition) : null,
    openUntil: edition?.mintEnd ?? null,
  } as const;
}

/**
 * The chain facts kept with a minted item (`nft.chain.facts`): pages work out what to show from them when they
 * render, so a listing that starts or ends later needs no new read of the chain.
 */
export type ChainFacts = Pick<TokenChainState, "edition" | "sale" | "commercialPriceMutez" | "salesPaused" | "offers" | "offersRoyalty">;

export const chainFactsOf = (state: TokenChainState): ChainFacts => ({
  edition: state.edition,
  sale: state.sale,
  commercialPriceMutez: state.commercialPriceMutez,
  salesPaused: state.salesPaused,
  ...(state.offers ? { offers: state.offers, offersRoyalty: state.offersRoyalty ?? null } : {}),
});

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isTime = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));
const countOrNull = (value: unknown) => (value === null ? null : isCount(value) ? value : undefined);
const timeOrNull = (value: unknown) => (value === null ? null : isTime(value) ? value : undefined);

function storedEdition(value: unknown): ChainEdition | null | undefined {
  if (value === null) return null;
  const source = record(value);
  if (!source) return undefined;
  const cap = countOrNull(source.cap);
  const mintEnd = timeOrNull(source.mintEnd);
  const commercialFloorMutez = countOrNull(source.commercialFloorMutez);
  if (cap === undefined || mintEnd === undefined || commercialFloorMutez === undefined) return undefined;
  if (!isCount(source.minted) || !isCount(source.sold) || !isCount(source.floorMutez) || !isCount(source.historyCount)) return undefined;
  if (typeof source.retired !== "boolean" || typeof source.closed !== "boolean" || typeof source.commercial !== "boolean") return undefined;
  return {
    cap,
    minted: source.minted,
    sold: source.sold,
    closed: source.closed,
    mintEnd,
    floorMutez: source.floorMutez,
    retired: source.retired,
    historyCount: source.historyCount,
    commercialFloorMutez,
    commercial: source.commercial,
  };
}

function storedSale(value: unknown): ChainSale | null | undefined {
  if (value === null) return null;
  const source = record(value);
  if (!source) return undefined;
  const end = timeOrNull(source.end);
  if (!isCount(source.priceMutez) || !isTime(source.start) || end === undefined || !isCount(source.maxPerWallet) || typeof source.paused !== "boolean") {
    return undefined;
  }
  return { priceMutez: source.priceMutez, start: source.start, end, maxPerWallet: source.maxPerWallet, paused: source.paused };
}

/** Stored facts read back, checked field by field: a record older than the facts, or not in their shape, gives null. */
export function storedChainState(tokenId: unknown, facts: unknown, readAt: unknown): TokenChainState | null {
  const source = record(facts);
  if (!isCount(tokenId) || !source || typeof source.salesPaused !== "boolean") return null;
  const edition = storedEdition(source.edition);
  const sale = storedSale(source.sale);
  const commercialPriceMutez = countOrNull(source.commercialPriceMutez);
  if (edition === undefined || sale === undefined || commercialPriceMutez === undefined) return null;
  const offers = storedOffers(source.offers);
  return {
    tokenId,
    edition,
    sale,
    commercialPriceMutez,
    salesPaused: source.salesPaused,
    readAt: isTime(readAt) ? readAt : new Date(0).toISOString(),
    ...(offers ? { offers, offersRoyalty: isCount(source.offersRoyalty) ? source.offersRoyalty : null } : {}),
  };
}
